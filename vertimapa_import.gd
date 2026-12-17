@tool
extends EditorScenePostImport
## Vertimapa: prepara el .glb exportado desde Vertimapa al importarlo en Godot.
## - Vertex colors activados y texturas pixeladas (nearest) en todos los materiales.
## - Materiales con varias texturas (VMMEZ_*) pasan a un ShaderMaterial que pone encima de A
##   las capas B, C y D según lo pintado en cada vértice (B en el alfa del color de vértice,
##   C y D en UV2).
## - Marcadores: VMSPAWN_* -> Marker3D (grupo vm_spawn), VMPUNTO_* -> Marker3D,
##   VMCAM_* + VMZONA_* -> Area3D (con res://scripts/zona_camara.gd si existe) con su Camera3D "Camara".
## Uso: selecciona el .glb > pestaña Importar > Import Script > este archivo > Reimportar.

const SHADER_CODE := """
shader_type spatial;
render_mode cull_back, diffuse_lambert, specular_disabled;
uniform sampler2D tex_a : source_color, hint_default_white, filter_nearest_mipmap, repeat_enable;
uniform sampler2D tex_b : source_color, hint_default_white, filter_nearest_mipmap, repeat_enable;
uniform sampler2D tex_c : source_color, hint_default_white, filter_nearest_mipmap, repeat_enable;
uniform sampler2D tex_d : source_color, hint_default_white, filter_nearest_mipmap, repeat_enable;
uniform float usa_b = 0.0;
uniform float usa_c = 0.0;
uniform float usa_d = 0.0;
uniform vec4 tinte : source_color = vec4(1.0);
varying vec4 vcol;
varying vec2 vpeso;
void vertex() {
	vcol = COLOR;
	vpeso = UV2;
}
void fragment() {
	vec3 c = texture(tex_a, UV).rgb;
	if (usa_b > 0.5) { c = mix(c, texture(tex_b, UV).rgb, clamp(vcol.a, 0.0, 1.0)); }
	if (usa_c > 0.5) { c = mix(c, texture(tex_c, UV).rgb, clamp(vpeso.x, 0.0, 1.0)); }
	if (usa_d > 0.5) { c = mix(c, texture(tex_d, UV).rgb, clamp(vpeso.y, 0.0, 1.0)); }
	ALBEDO = c * tinte.rgb * vcol.rgb;
	ROUGHNESS = 1.0;
}
"""
const SCRIPT_ZONA := "res://scripts/zona_camara.gd"

var _shader: Shader


func _post_import(scene: Node) -> Object:
	var texturas_b := {}
	var borrar: Array[Node] = []
	_recoger(scene, texturas_b, borrar)
	for n in borrar:
		n.get_parent().remove_child(n)
		n.free()
	_arreglar(scene, texturas_b)
	_marcadores(scene)
	return scene


func _recoger(n: Node, texturas_b: Dictionary, borrar: Array[Node]) -> void:
	var nom := String(n.name)
	if n is MeshInstance3D and (nom.begins_with("VMTEX_") or nom.begins_with("VMTEXC_") or nom.begins_with("VMTEXD_")):
		var capa := "B"
		if nom.begins_with("VMTEXC_"):
			capa = "C"
		elif nom.begins_with("VMTEXD_"):
			capa = "D"
		var mi := n as MeshInstance3D
		if mi.mesh and mi.mesh.get_surface_count() > 0:
			var m := mi.mesh.surface_get_material(0)
			if m is BaseMaterial3D:
				texturas_b[capa + nom.get_slice("_", 1)] = (m as BaseMaterial3D).albedo_texture
		borrar.append(n)
		return
	for c in n.get_children():
		_recoger(c, texturas_b, borrar)


func _arreglar(n: Node, texturas_b: Dictionary) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).mesh:
		var mesh := (n as MeshInstance3D).mesh
		for i in mesh.get_surface_count():
			var m := mesh.surface_get_material(i)
			if not (m is BaseMaterial3D):
				continue
			var bm := m as BaseMaterial3D
			var nombre := String(bm.resource_name)
			if nombre.begins_with("VMMEZ_"):
				if _shader == null:
					_shader = Shader.new()
					_shader.code = SHADER_CODE
				var sm := ShaderMaterial.new()
				sm.resource_name = nombre
				sm.shader = _shader
				sm.set_shader_parameter("tex_a", bm.albedo_texture)
				var idx := nombre.get_slice("_", 1)
				for capa in ["b", "c", "d"]:
					var t = texturas_b.get(capa.to_upper() + idx)
					sm.set_shader_parameter("tex_" + capa, t)
					sm.set_shader_parameter("usa_" + capa, 1.0 if t != null else 0.0)
				sm.set_shader_parameter("tinte", bm.albedo_color)
				mesh.surface_set_material(i, sm)
			else:
				bm.vertex_color_use_as_albedo = true
				bm.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST_WITH_MIPMAPS
				bm.roughness = 1.0
				bm.metallic_specular = 0.0
	for c in n.get_children():
		_arreglar(c, texturas_b)


func _todos(n: Node, lista: Array[Node]) -> void:
	lista.append(n)
	for c in n.get_children():
		_todos(c, lista)


func _poseer(n: Node, raiz: Node) -> void:
	n.owner = raiz
	for c in n.get_children():
		_poseer(c, raiz)


func _marcadores(scene: Node) -> void:
	var nodos: Array[Node] = []
	_todos(scene, nodos)
	var camaras := {}
	for n in nodos:
		var nom := String(n.name)
		if nom.begins_with("VMCAM_") and n is Node3D:
			camaras[nom.trim_prefix("VMCAM_")] = n
	for n in nodos:
		if not (n is Node3D):
			continue
		var n3 := n as Node3D
		var nom := String(n.name)
		if nom.begins_with("VMSPAWN_") or nom.begins_with("VMPUNTO_"):
			var mk := Marker3D.new()
			mk.name = nom.trim_prefix("VMSPAWN_").trim_prefix("VMPUNTO_")
			mk.transform = n3.transform
			if nom.begins_with("VMSPAWN_"):
				mk.add_to_group("vm_spawn", true)
			var padre := n.get_parent()
			padre.add_child(mk)
			mk.owner = scene
			padre.remove_child(n)
			n.free()
		elif nom.begins_with("VMZONA_"):
			var clave := nom.trim_prefix("VMZONA_")
			var zona := Area3D.new()
			var gira := clave.ends_with("__G")
			zona.name = "Zona" + clave.trim_suffix("__G")
			if ResourceLoader.exists(SCRIPT_ZONA):
				zona.set_script(load(SCRIPT_ZONA))
				if gira:
					zona.set("seguir_jugador", true)
			var t := n3.transform
			var tam := t.basis.get_scale()
			zona.transform = Transform3D(Basis(), t.origin)
			var forma := CollisionShape3D.new()
			forma.name = "Forma"
			var caja := BoxShape3D.new()
			caja.size = tam
			forma.shape = caja
			zona.add_child(forma)
			var padre := n.get_parent()
			padre.add_child(zona)
			var cam_nodo = camaras.get(clave)
			if cam_nodo:
				var cam3 := cam_nodo as Node3D
				var global_cam := cam3.transform
				var nueva := Camera3D.new()
				nueva.name = "Camara"
				if cam_nodo is Camera3D:
					nueva.fov = (cam_nodo as Camera3D).fov
				nueva.transform = zona.transform.affine_inverse() * global_cam
				zona.add_child(nueva)
				cam_nodo.get_parent().remove_child(cam_nodo)
				cam_nodo.free()
			_poseer(zona, scene)
			padre.remove_child(n)
			n.free()

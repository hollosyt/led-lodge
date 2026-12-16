import * as THREE from "three";

// A small luminous lens sits in a dark socket. The flat underside lies
// inside the shell, and the lens apex is at the specified protrusion.
export function lensGeometry(radius: number, height: number, detail = false) {
  const profile = [new THREE.Vector2(radius, -0.004)];
  const dome = Math.min(radius, height);
  const steps = detail ? 24 : 8;
  for (let i = 0; i <= steps; i++) {
    const angle = ((Math.PI / 2) * i) / steps;
    profile.push(
      new THREE.Vector2(
        radius * Math.cos(angle),
        height - dome + dome * Math.sin(angle),
      ),
    );
  }
  return new THREE.LatheGeometry(profile, detail ? 64 : 16);
}
export function lensMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 tint;
      varying float facing;
      void main(){
        vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.);
        facing=max(0.,dot(normalize(normalMatrix*transpose(inverse(mat3(instanceMatrix)))*normal),normalize(-mv.xyz)));
        tint=instanceColor;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `
      varying vec3 tint;
      varying float facing;
      void main(){
        float power=max(tint.r,max(tint.g,tint.b));
        vec3 light=tint*(1.3+facing*1.4)+vec3(power*pow(facing,3.)*.66);
        gl_FragColor=vec4(light+vec3(.013,.015,.022),1.);
        #include <colorspace_fragment>
      }`,
  });
}
// Camera-facing haloes blend into the surface and fade on the far side.
export function halos(points: THREE.Vector3[], size: number) {
  const geometry = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(2, 2);
  geometry.index = plane.index;
  geometry.setAttribute("position", plane.attributes.position);
  geometry.setAttribute(
    "centerPos",
    new THREE.InstancedBufferAttribute(
      new Float32Array(points.flatMap((v) => v.toArray())),
      3,
    ),
  );
  const tint = new THREE.InstancedBufferAttribute(
    new Float32Array(3 * points.length),
    3,
  );
  geometry.setAttribute("tint", tint);
  geometry.instanceCount = points.length;
  const material = new THREE.ShaderMaterial({
    uniforms: { size: { value: size }, xray: { value: false } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 centerPos;
      attribute vec3 tint;
      varying vec2 pos;
      varying vec3 light;
      uniform float size;
      uniform bool xray;
      void main(){
        vec4 mv=modelViewMatrix*vec4(centerPos,1.);
        float facing=dot(normalize(normalMatrix*centerPos),normalize(-mv.xyz));
        light=tint*(xray?.38:smoothstep(-.21,.35,facing));
        pos=position.xy;
        float extent=size*length(modelMatrix[0].xyz);
        mv.xy+=pos*extent;
        mv.z+=min(extent*.66,-mv.z*.045);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `
      varying vec2 pos;
      varying vec3 light;
      void main(){
        float r=length(pos);
        float glow=.66*exp(-5.*r)+.17*exp(-3.*r*r);
        float strength = min(1., 5.*max(light.r,max(light.g,light.b)));
        gl_FragColor=vec4(light,glow*strength*(1.-smoothstep(.72,1.,r)));
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, tint };
}

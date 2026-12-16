import * as THREE from "three";
import {
  buildBloom,
  linerRadius,
  textures,
  type Botanical,
} from "./botanical.ts";
import type { Point } from "./core.ts";

// Splat LED colors into a spherical irradiance map. Cache the normalized
// weights while the geometry changes. Angle is measured in 3D so the blur
// remains continuous at the seam and the poles.
export function diffuseField(
  points: Point[],
  order: number[],
  depth: number,
  diffusion: number,
) {
  // A broad blur needs fewer samples. Keep the work per frame bounded
  // even on the densest globe with the softest diffuser.
  const sigma = Math.hypot(
    1.25 / Math.sqrt(points.length),
    (0.72 - depth / 100) * 0.48 + 0.0024 * diffusion,
  );
  const height = Math.min(64, Math.ceil(6 / sigma)),
    width = height * 2;
  const data = new Uint8Array(width * height * 4).fill(255);
  const map = new THREE.DataTexture(data, width, height);
  map.wrapS = THREE.RepeatWrapping;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  const directions = order.map((i) => points[i]);
  const falloff = 1 / (2 * sigma * sigma);
  const offsets = new Uint32Array(width * height + 1);
  const sources: number[] = [],
    weights: number[] = [];
  const p = new THREE.Vector3();
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      p.setFromSphericalCoords(
        1,
        (Math.PI * (y + 0.5)) / height,
        2 * Math.PI * ((x + 0.5) / width - 0.5),
      );
      let sum = 0;
      const start = sources.length;
      for (let i = 0; i < directions.length; i++) {
        const q = directions[i];
        const d = 2 * (1 - (q.x * p.x + q.y * p.y + q.z * p.z)) * falloff;
        if (d > 5) continue;
        const w = Math.exp(-d);
        sources.push(i * 3);
        weights.push(w);
        sum += w;
      }
      for (let i = start; i < sources.length; i++) weights[i] /= sum;
      offsets[y * width + x + 1] = sources.length;
    }
  const src = Uint16Array.from(sources),
    w = Float32Array.from(weights);
  return {
    map,
    update(colors: Float32Array) {
      for (let i = 0; i < width * height; i++) {
        let r = 0,
          g = 0,
          b = 0;
        for (let j = offsets[i]; j < offsets[i + 1]; j++) {
          const k = src[j];
          r += colors[k] * w[j];
          g += colors[k + 1] * w[j];
          b += colors[k + 2] * w[j];
        }
        data[i * 4] = Math.min(255, r * 255);
        data[i * 4 + 1] = Math.min(255, g * 255);
        data[i * 4 + 2] = Math.min(255, b * 255);
      }
      map.needsUpdate = true;
    },
  };
}

// Approximate ambient shading with a blurred radial depth map. Recessed
// surfaces darken in the shadow of the overlapping blades above them.
function reliefMap(vertices: Float32Array) {
  const w = 160,
    h = 80;
  let radii = new Float32Array(w * h).fill(linerRadius);
  const p = new THREE.Vector3();
  for (let i = 0; i < vertices.length; i += 3) {
    p.fromArray(vertices, i);
    const r = p.length();
    const x = Math.floor(w * (0.5 + Math.atan2(p.x, p.z) / (2 * Math.PI))) % w;
    const y = Math.min(h - 1, Math.floor((h * Math.acos(p.y / r)) / Math.PI));
    radii[y * w + x] = Math.max(r, radii[y * w + x]);
  }
  for (let pass = 0; pass < 4; pass++) {
    const next = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let sum = 0,
          highest = 0;
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const r =
              radii[
                Math.min(h - 1, Math.max(0, y + j)) * w + ((x + i + w) % w)
              ];
            highest = Math.max(highest, r);
            sum += r;
          }
        next[y * w + x] = pass ? sum / 9 : highest;
      }
    radii = next;
  }
  const map = new THREE.DataTexture(
    Uint8Array.from(radii, (r) => Math.round(r * 255)),
    w,
    h,
    THREE.RedFormat,
  );
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

const vertexShader = `
 varying vec3 surface,viewNormal,eye;
 varying vec2 st;
 void main(){
   surface=position;
   st=uv;
   viewNormal=normalMatrix*normal;
   vec4 mv=modelViewMatrix*vec4(position,1.);
   eye=-mv.xyz;
   gl_Position=projectionMatrix*mv;
 }
`;
const fragmentShader = `
 varying vec3 surface,viewNormal,eye;
 varying vec2 st;
 uniform sampler2D field,reliefField;
 uniform bool lights;
 uniform float transmission,scale,relief,pearl,edge,contrast;
 uniform int style;
 const float tau=6.2831853;
 float random2(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
 }
 float line(float q,float w){
  float aa=min(.4,max(fwidth(q),.001));
  return (1.-smoothstep(w-aa,w+aa,abs(fract(q+.5)-.5)))*(1.-smoothstep(.22,.65,aa));
 }
 float cells(vec2 p){
  vec2 grid=floor(p),f=fract(p);
  float a=5.,b=5.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
   vec2 q=vec2(x,y);
   vec2 d=q+.18+.64*vec2(random2(q+grid),random2(grid+q+9.))-f;
   float r=dot(d,d);
   b=min(b,max(a,r));a=min(a,r);
  }
  return smoothstep(.0,.16,sqrt(b)-sqrt(a));
 }
 float pattern(float x,float t){
   float u=abs(x);
   float spine=exp(-u*46.);
   float a=(t-.21*u-.07*u*u)*scale;
   if(style==1)return .72*spine+.42*line(a*9.,.038)*(1.-.6*u)+.19*line(a*36.+.22*sin(x*13.),.056);
   if(style==2)return .5+.5*cos(tau*x*scale*6.+1.2*sin(t*8.));
   if(style==3)return random2(floor(vec2(x,t*2.)*scale*78.));
   if(style==4)return cells(vec2(x,t*2.)*scale*6.);
   if(style==5)return .42*line((x+.04*sin(t*8.+x*5.))*scale*24.,.19)+.56*line((x-.05*sin(t*6.))*scale*7.,.1);
   return 0.;
 }
 void main(){
  vec3 dir=normalize(surface);
  vec2 loc=vec2(.5+atan(dir.x,dir.z)/tau,acos(clamp(dir.y,-1.,1.))/3.14159265);
  vec3 light=lights?texture2D(field,loc).rgb:vec3(0.);
  vec3 n=normalize(viewNormal)*(gl_FrontFacing?1.:-1.);
  vec3 v=normalize(eye);
  float x=st.x*2.-1.,t=st.y;
  float pat=0.,rim=0.,shade=.22;
  #ifndef LINER
   pat=pattern(x,t)*relief;
   float border=min((1.-abs(x))*.5,1.-t);
   rim=(.45*exp(-border*23.)+.55*exp(-border*110.))*edge;
   float height=clamp((length(surface)-.68)*3.125,0.,1.);
   float depth=smoothstep(.0,1.,height*.62+t*.38);
   float cover=texture2D(reliefField,loc).r-length(surface);
   float ao=1.-.84*smoothstep(.015,.165,cover);
   shade=mix(.85,(.14+1.05*depth)*ao,contrast);
   shade*=.65+.35*smoothstep(0.,.08,border);
   n=normalize(n+vec3(-dFdx(pat),-dFdy(pat),0.)*.58);
  #endif
  float facing=abs(dot(n,v));
  float key=clamp(dot(n,normalize(vec3(-.46,.76,.57))),0.,1.);
  float sheen=pow(1.-facing,2.);
  float spec=pow(max(0.,dot(n,normalize(v+normalize(vec3(-.5,.6,.72))))),22.);
  vec3 film=.5+.5*cos(vec3(.2,2.3,4.5)+facing*7.+t*2.5);
  float power=max(light.r,max(light.g,light.b));
  vec3 lamp=pow(light,vec3(2.05))*transmission*2.15;
  lamp=mix(lamp,lamp*(.5+film)+power*film*.38,pearl*transmission);
  vec3 base=vec3(.043,.05,.078)*(.58+1.45*key)*(1.-transmission*.48);
  if(!lights)base=vec3(.36,.38,.45)*(.55+key*.85);
  vec3 color=(base+lamp*(.57+.55*key))*shade*(1.-.86*pat);
  color+=(vec3(.13,.15,.2)+lamp*.46)*(rim+.21*spec+.28*sheen+pat*.11);
  color+=film*pearl*(.027+sheen*.14);
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
 }
`;

export function botanicalLayer() {
  const group = new THREE.Group();
  const uniforms = {
    lights: { value: true },
    field: { value: null as THREE.DataTexture | null },
    reliefField: { value: null as THREE.DataTexture | null },
    style: { value: 0 },
    transmission: { value: 0 },
    scale: { value: 0 },
    relief: { value: 0 },
    pearl: { value: 0 },
    edge: { value: 0 },
    contrast: { value: 0 },
  };
  const petals = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
    }),
  );
  const liner = new THREE.Mesh(
    new THREE.SphereGeometry(linerRadius, 80, 52),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      defines: { LINER: 1 },
    }),
  );
  group.add(liner, petals);
  let previous: Botanical | undefined,
    field: ReturnType<typeof diffuseField> | undefined,
    previousOrder: number[] | undefined;
  function update(
    s: Botanical,
    points: Point[],
    order: number[],
    colors: Float32Array,
    lights = true,
  ) {
    const finish = s.finish;
    if (s.shape !== previous?.shape) {
      const { vertices, indices, uv } = buildBloom(s.shape);
      uniforms.reliefField.value?.dispose();
      uniforms.reliefField.value = reliefMap(vertices);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
      geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      geometry.computeVertexNormals();
      petals.geometry.dispose();
      petals.geometry = geometry;
    }
    if (
      !field ||
      previousOrder !== order ||
      s.depth !== previous?.depth ||
      previous.finish.diffusion !== finish.diffusion
    ) {
      field?.map.dispose();
      field = diffuseField(points, order, s.depth, finish.diffusion);
      uniforms.field.value = field.map;
      previousOrder = order;
    }
    uniforms.style.value = textures.indexOf(finish.texture);
    for (const key of [
      "scale",
      "relief",
      "transmission",
      "pearl",
      "edge",
      "contrast",
    ] as const)
      uniforms[key].value = finish[key] / 100;
    uniforms.lights.value = lights;
    if (lights) field.update(colors);
    previous = s;
  }
  return {
    group,
    liner,
    update,
    dispose() {
      group.removeFromParent();
      for (const o of [petals, liner]) {
        o.geometry.dispose();
        o.material.dispose();
      }
      field?.map.dispose();
      uniforms.reliefField.value?.dispose();
    },
  };
}

import * as THREE from "three";

export type Filament = "black" | "white";

// The model has unit radius. Use the physical build height (Y) to keep the
// scale of the filament ridges independent of the camera and sphere size.
export function printedShell() {
  const material = new THREE.MeshStandardMaterial({
    roughness: 0.79,
    metalness: 0,
  });
  const layers = { value: 2000 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.layerCount = layers;
    shader.vertexShader =
      "varying vec3 shellPoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n shellPoint=position;",
      );
    shader.fragmentShader =
      "varying vec3 shellPoint; uniform float layerCount;\n" +
      shader.fragmentShader.replace(
        "#include <normal_fragment_begin>",
        `
      #include <normal_fragment_begin>
      vec3 surface=normalize(shellPoint);
      float layer=(surface.y*.5+.5)*layerCount;
      // Fade ridges below pixel resolution so distant layers don't shimmer.
      float detail=1.-smoothstep(.2,.6,fwidth(layer));
      float phase=layer*6.2831853;
      vec3 tangentY=vec3(0.,1.,0.)-surface*surface.y;
      vec3 viewTangent=mat3(viewMatrix)*tangentY;
      normal=normalize(normal+viewTangent*(.18*sin(phase)*detail));
      float bead=.5+.5*cos(phase);
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5;
      diffuseColor.rgb*=1.0-.12*bead*detail+.052*grain;
      `,
      );
  };
  return {
    material,
    update(filament: Filament, diameter: number, height: number) {
      layers.value = diameter / height;
      material.color.set(filament === "white" ? "#b8b6b3" : "#15161c");
    },
  };
}

// An instanced patch hugs the shell at each socket. Approximate local diffuse
// return with a cosine-weighted inverse-square falloff from a finite LED lens.
export function socketSpill(
  leds: THREE.InstancedMesh,
  radius: number,
  height: number,
) {
  const extent = Math.min(0.42, 6 * radius + height);
  // The midpoint of each triangle falls slightly inside the sphere. Keep
  // this chord error below the radial depth bias, including at close zoom.
  const divisions = Math.max(6, Math.ceil(extent / 0.025));
  const patch = new THREE.PlaneGeometry(
    extent * 2,
    extent * 2,
    divisions,
    divisions,
  );
  patch.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      reflectance: { value: 0.12 },
      lens: { value: radius },
      rise: { value: height },
      extent: { value: extent },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 offset;
      varying vec3 light;
      void main(){
        offset=position.xz;
        light=instanceColor;
        vec3 p=normalize((instanceMatrix*vec4(position,1.)).xyz);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p*1.00078,1.);
      }`,
    fragmentShader: `
      varying vec2 offset;
      varying vec3 light;
      uniform float reflectance,lens,rise,extent;
      void main(){
        float d=length(offset);
        if(d<lens*1.14 || d>extent)discard;
        float h=max(.25*lens,rise*.62);
        float r2=d*d+h*h;
        float spill=reflectance*lens*lens*h/(r2*sqrt(r2));
        float fade=1.-smoothstep(extent*.68,extent,d);
        gl_FragColor=vec4(sqrt(light),min(.75,spill)*fade);
      }`,
  });
  // Reuse the lens transforms and per-frame color buffer.
  const mesh = new THREE.InstancedMesh(patch, material, leds.count);
  mesh.instanceMatrix = leds.instanceMatrix;
  mesh.instanceColor = leds.instanceColor;
  mesh.frustumCulled = false;
  return mesh;
}

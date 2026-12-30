import { BoxGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, BufferAttribute, BufferGeometry, Points, AdditiveBlending } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { mulberry32 } from '../textures.js'

// Thousands of simple fans: boxes, instanced in eight sectors (so those behind the camera are
// skipped) and animated entirely in the vertex shader. `energy` makes them bounce and throw their
// arms up; coloured light sweeps across them.
const SECTORS = 8
const SHIRTS = ['#c9352f', '#2f5fd0', '#e8b33a', '#3aa76a', '#8a4fd0', '#e06aa0', '#d8d8de', '#3a3f4c', '#ef7b2d', '#2aa3b8']
const SKINS = ['#f0c8a4', '#d9a27a', '#a8714a', '#7a4c2e', '#4f301d']

function fanGeometry() {
  // part: 0 body, 1 head, 2 left arm, 3 right arm
  const part = (geo, p) => {
    const n = geo.toNonIndexed()
    // Nobody sees the undersides.
    const pos = n.attributes.position
    const nor = n.attributes.normal
    const P = [], N = []
    for (let i = 0; i < pos.count; i += 3) {
      if (nor.getY(i) < -0.5) continue
      for (let k = i; k < i + 3; k++) {
        P.push(pos.getX(k), pos.getY(k), pos.getZ(k))
        N.push(nor.getX(k), nor.getY(k), nor.getZ(k))
      }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3))
    g.setAttribute('part', new BufferAttribute(new Float32Array(P.length / 3).fill(p), 1))
    return g
  }
  return mergeGeometries([
    part(new BoxGeometry(0.52, 0.72, 0.32).translate(0, 0.36, 0), 0),
    part(new BoxGeometry(0.32, 0.34, 0.32).translate(0, 0.9, 0), 1),
    part(new BoxGeometry(0.13, 0.55, 0.15).translate(0.33, 0.42, 0), 2),
    part(new BoxGeometry(0.13, 0.55, 0.15).translate(-0.33, 0.42, 0), 3),
  ])
}

export function createCrowd(rows, count = 3600) {
  // rows: [{ radius, y }]
  const rand = mulberry32(77)
  const seats = []
  const length = rows.reduce((n, r) => n + r.radius, 0)
  for (const r of rows) {
    const n = Math.round((count * r.radius) / length)
    for (let i = 0; i < n; i++) {
      const a = ((i + (rand() - 0.5) * 0.5) / n) * Math.PI * 2
      // Keep the two tunnels (at -X and +X) free.
      const side = Math.abs(Math.cos(a) * r.radius)
      if (side < 2.7) continue
      seats.push({ a, r: r.radius + (rand() - 0.5) * 0.25, y: r.y, k: rand() })
    }
  }
  seats.sort((p, q) => p.k - q.k) // so that lowering `count` thins the crowd evenly
  const uniforms = UniformsUtils.merge([UniformsLib.fog, { time: { value: 0 }, energy: { value: 0.3 }, sweep: { value: new Color('#5a78ff') }, sweep2: { value: new Color('#ff3a3a') }, level: { value: 1 } }])
  const material = new ShaderMaterial({
    uniforms,
    fog: true,
    vertexShader: `
      attribute float part; attribute vec4 fan; // random phase, eagerness, skin index colour packed below
      attribute vec3 shirt; attribute vec3 skin;
      uniform float time; uniform float energy;
      varying vec3 vCol; varying vec3 vN; varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){
        vec3 p=position; vec3 n=normal;
        float eager=smoothstep(fan.y, fan.y+.25, energy);
        float beat=time*(5.+fan.x*2.5)+fan.x*40.;
        float jump=abs(sin(beat))*(.04+.34*eager);
        float sway=sin(time*1.3+fan.x*30.)*.05;
        if(part>1.5){
          float s=part>2.5?-1.:1.;
          float up=eager*(.75+.25*sin(beat+s));
          float a=s*(.12+2.75*up);
          vec2 q=p.xy-vec2(.33*s,.66); float c=cos(a), si=sin(a);
          p.xy=vec2(c*q.x-si*q.y, si*q.x+c*q.y)+vec2(.33*s,.66);
          n.xy=vec2(c*n.x-si*n.y, si*n.x+c*n.y);
        }
        p.x+=sway*p.y; p.y+=jump;
        vec4 w=modelMatrix*instanceMatrix*vec4(p,1.);
        vN=normalize(mat3(instanceMatrix)*n); vW=w.xyz;
        vCol=part<.5||(part>1.5&&p.y<.3)?shirt:(part>1.5?mix(shirt,skin,.5):skin);
        vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 sweep; uniform vec3 sweep2; uniform float time; uniform float level;
      varying vec3 vCol; varying vec3 vN; varying vec3 vW;
      #include <fog_pars_fragment>
      void main(){
        float a=atan(vW.x,vW.z);
        float s1=pow(max(0.,cos(a-time*.55)),5.); float s2=pow(max(0.,cos(a+time*.41+2.)),5.);
        vec3 toCage=normalize(vec3(-vW.x,2.-vW.y,-vW.z));
        float d=max(0.,dot(vN,toCage)); float top=max(0.,vN.y);
        float near=clamp(1.-(length(vW.xz)-9.)/20.,0.,1.);
        vec3 light=vec3(.045,.05,.075)+vec3(1.,.94,.84)*d*near*near*.6+(sweep*s1+sweep2*s2)*(.35+top*.9)*level;
        light+=mix(vec3(.10,.02,.03),vec3(.02,.04,.13),smoothstep(-8.,8.,vW.x));
        gl_FragColor=vec4(vCol*light,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
  const geometry = fanGeometry()
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), s = new Vector3(), p = new Vector3(), c = new Color()
  const sectors = Array.from({ length: SECTORS }, () => [])
  for (const seat of seats) sectors[(Math.floor((seat.a / (Math.PI * 2)) * SECTORS) + SECTORS) % SECTORS].push(seat)
  const meshes = sectors.map((list) => {
    const geo = geometry.clone()
    const fan = new Float32Array(list.length * 4)
    const shirt = new Float32Array(list.length * 3)
    const skin = new Float32Array(list.length * 3)
    const mesh = new InstancedMesh(geo, material, list.length)
    list.forEach((seat, i) => {
      const x = Math.sin(seat.a) * seat.r
      const z = Math.cos(seat.a) * seat.r
      const h = 0.9 + rand() * 0.25
      m.compose(p.set(x, seat.y, z), q.setFromAxisAngle(up, seat.a + Math.PI + (rand() - 0.5) * 0.3), s.set(1, h, 1))
      mesh.setMatrixAt(i, m)
      fan.set([rand(), 0.12 + rand() * 0.75, 0, 0], i * 4)
      c.set(SHIRTS[Math.floor(rand() * SHIRTS.length)]).toArray(shirt, i * 3)
      c.set(SKINS[Math.floor(rand() * SKINS.length)]).toArray(skin, i * 3)
    })
    geo.setAttribute('fan', new InstancedBufferAttribute(fan, 4))
    geo.setAttribute('shirt', new InstancedBufferAttribute(shirt, 3))
    geo.setAttribute('skin', new InstancedBufferAttribute(skin, 3))
    mesh.computeBoundingSphere()
    mesh.userData.full = list.length
    return mesh
  })

  // Phones and camera flashes among the seats: one draw call, twinkling in the shader.
  const lights = seats.filter((_, i) => i % 7 === 0)
  const lp = new Float32Array(lights.length * 3)
  const lr = new Float32Array(lights.length)
  lights.forEach((l, i) => {
    lp.set([Math.sin(l.a) * (l.r - 0.35), l.y + 1.25, Math.cos(l.a) * (l.r - 0.35)], i * 3)
    lr[i] = rand()
  })
  const pg = new BufferGeometry()
  pg.setAttribute('position', new BufferAttribute(lp, 3))
  pg.setAttribute('r', new BufferAttribute(lr, 1))
  const phoneMat = new ShaderMaterial({
    uniforms: { time: uniforms.time, energy: uniforms.energy, flash: { value: 0 }, px: { value: 500 } },
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `attribute float r; uniform float time; uniform float energy; uniform float flash; uniform float px; varying float vA;
      void main(){ float held=step(r,.22+energy*.4)*.55; float pop=pow(max(0.,sin(time*(1.5+r*3.)+r*91.)),220.)*(1.+energy);
        float burst=flash*step(fract(r*13.+floor(time*14.)*.37),.35);
        vA=held+pop*1.5+burst*1.6; vec4 p=modelViewMatrix*vec4(position,1.); gl_PointSize=min(26.,(.09+.22*(pop+burst))*px/-p.z); gl_Position=projectionMatrix*p; }`,
    fragmentShader: `varying float vA; void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.05,d)*vA; if(a<.02) discard; gl_FragColor=vec4(vec3(.85,.92,1.)*a,a); }`,
  })
  const phones = new Points(pg, phoneMat)
  phones.frustumCulled = false

  let energy = 0.3
  let base = 0.3
  let flash = 0
  return {
    objects: [...meshes, phones],
    uniforms,
    phoneMat,
    // fraction of the seats that are filled (graphics quality)
    setAmount(k) {
      for (const mesh of meshes) mesh.count = Math.round(mesh.userData.full * k)
      phones.geometry.setDrawRange(0, Math.round(lights.length * k))
    },
    base: (v) => (base = v),
    excite(v) {
      energy = Math.max(energy, v)
    },
    flash(v = 1) {
      flash = v
    },
    update(dt) {
      uniforms.time.value += dt
      energy += (base - energy) * (1 - Math.exp(-0.55 * dt))
      uniforms.energy.value += (energy - uniforms.energy.value) * Math.min(1, dt * 7)
      flash = Math.max(0, flash - dt * 0.35)
      phoneMat.uniforms.flash.value = flash
    },
    get fans() {
      return seats.length
    },
  }
}

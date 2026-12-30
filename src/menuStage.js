import { AmbientLight, Color, DirectionalLight, LinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderTarget } from 'three'
import * as audio from './audio.js'
import { motionScale } from './fight/camera.js'
import * as P from './fight/poses.js'
import { ATTACK, BLOCK, DODGING, IDLE } from './shared/sim.js'
import { BODY_KICK, CROSS, HEAD_KICK, JAB, LEG_KICK, MOVES, OVERHAND, UPPERCUT } from './shared/moves.js'
import { layout } from './ui/layout.js'

// The 3D behind the menus. `hub`: your fighter shadow boxing in the cage, beside the buttons.
// `versus`: two fighters on a red and blue backdrop, the unknown one as a glowing outline. Both use
// the two fighters of the arena, so a menu costs no extra characters. The versus scene draws only
// a backdrop and the fighters: far cheaper than the arena.
// Field of view, and metres of picture one fighter needs with gloves and bounce. The versus lens is
// long, so fighters at the sides are not stretched.
const LENS = { hub: { fov: 30, tall: 2.3 }, versus: { fov: 17, tall: 2.42 } }
const COMBOS = [[JAB, CROSS], [JAB, JAB, CROSS], [JAB, CROSS, HEAD_KICK], [LEG_KICK, CROSS], [JAB, OVERHAND], [UPPERCUT], [JAB, BODY_KICK], [CROSS, HEAD_KICK]]
const FULL_QUAD = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }'

const quad = (material, order) => {
  const m = new Mesh(new PlaneGeometry(2, 2), material)
  m.frustumCulled = false
  m.renderOrder = order
  return m
}

export class MenuStage {
  constructor({ stage, arena, effects, fighters, referee }) {
    Object.assign(this, { stage, arena, effects, fighters, referee })
    this.mode = '' // '', 'hub' or 'versus'
    this.known = false // versus: the opponent is shown
    this.time = 0
    this.push = 0
    this.pushV = 0
    this.view = { x: 0, z: 0, fx: 0, fz: 1, vx: 0, vz: 0, st: IDLE, t: 0, dur: 0, move: JAB, charge: 0, heavy: false, slow: 1, hit: 0, sta: 100, rocked: 0, zone: 0 }
    this.queue = []
    this.rest = 1
    this.last = -1
    this.poseT = 0
    this.offset = ''
    this.floor = () => 0.67 // upright screens: where the buttons begin, as a fraction (game.js)
    this.aside = false // a panel covers the left: the fighter steps to the right of it
    this.across = 0.655

    const scene = (this.scene = new Scene())
    scene.environment = arena.scene.environment
    scene.environmentIntensity = 0.35
    this.backdrop = new ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { time: { value: 0 }, aspect: { value: 1.8 } },
      vertexShader: FULL_QUAD,
      fragmentShader: `varying vec2 vUv; uniform float time; uniform float aspect;
        float band(float d,float at,float w){ return smoothstep(at-w,at-w*.7,d)*smoothstep(at+w,at+w*.7,d); }
        void main(){
          vec2 p=vec2((vUv.x-.5)*aspect,vUv.y-.5);
          float d=p.x-p.y*.52; // along the slanted stripes
          float e=.5*aspect; float drift=sin(time*.35)*.02;
          vec3 c=mix(vec3(.022,.004,.012),vec3(.002,.008,.028),smoothstep(-.25,.25,p.x));
          float r=smoothstep(-.12*e,-1.15*e,d), b=smoothstep(.2*e,1.2*e,d);
          c+=vec3(.26,.004,.02)*r*r+vec3(.002,.035,.13)*b*b;
          c+=vec3(.22,.004,.016)*(band(d,-e*.93+drift,.1)*.55+band(d,-e*.72-drift,.012)*.8+band(d,-e*1.1,.03));
          c+=vec3(.004,.07,.24)*(band(d,e*.92-drift,.09)*.4+band(d,e*.74+drift,.01)*.8+band(d,e*1.08,.025));
          c+=vec3(.16,.004,.02)*exp(-dot(p-vec2(-.56*e,-.5),p-vec2(-.56*e,-.5))*9.);
          c+=vec3(.003,.045,.15)*exp(-dot(p-vec2(.56*e,-.5),p-vec2(.56*e,-.5))*9.);
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    scene.add(quad(this.backdrop, -2))
    const key = new DirectionalLight('#fff2e2', 1.5)
    const red = new DirectionalLight('#ff2a35', 1.7)
    const blue = new DirectionalLight('#2f74ff', 2.1)
    key.position.set(0.6, 3, 6)
    red.position.set(-5, 1.6, -0.6)
    blue.position.set(5, 1.6, -0.6)
    scene.add(key, red, blue, new AmbientLight('#aab6e0', 0.5))

    // The unknown opponent is drawn small and black into its own target; one quad turns that into
    // a silhouette with a glowing edge.
    this.maskScene = new Scene()
    this.maskScene.overrideMaterial = new MeshBasicMaterial({ color: '#000000', fog: false })
    this.mask = new WebGLRenderTarget(16, 16, { minFilter: LinearFilter, magFilter: LinearFilter })
    this.edge = new ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      uniforms: { map: { value: this.mask.texture }, px: { value: new Vector2() }, glow: { value: 1 } },
      vertexShader: FULL_QUAD,
      fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform vec2 px; uniform float glow;
        void main(){
          if(vUv.x<.5) discard;
          float a=texture2D(map,vUv).a, n=0., f=0.;
          for(int i=0;i<8;i++){ float t=float(i)*.7854; vec2 o=vec2(cos(t),sin(t))*px;
            n=max(n,texture2D(map,vUv+o*3.).a); f+=texture2D(map,vUv+o*8.).a*.125; }
          float line=max(0.,n-a), halo=f*(1.-a)*.45;
          vec3 c=mix(vec3(.004,.006,.014),vec3(.02,.5,1.15)*glow,clamp(line+halo,0.,1.));
          gl_FragColor=vec4(c,max(a,max(line,halo)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    this.edgeQuad = quad(this.edge, -1)
    scene.add(this.edgeQuad)
    this.clear = new Color()
  }

  move(fighter, scene) {
    if (fighter.scene === scene) return
    fighter.scene = scene
    scene.add(fighter.group)
    for (const h of fighter.gear?.hands ?? []) scene.add(h.group)
  }

  hub() {
    const [a, b] = this.fighters
    this.mode = 'hub'
    this.offset = ''
    for (const f of [a, b]) this.move(f, this.arena.scene)
    for (const f of [a, b, this.referee]) f.reset()
    b.setVisible(false)
    this.referee.setVisible(false)
    a.y = 0
    a.setVisible(true)
    this.queue.length = 0
    this.rest = 0.6
    this.view.st = IDLE
    this.effects.floorY = 0
    this.arena.mood('menu')
    this.arena.crowdBase(0.4)
    this.arena.emblem()
    this.stage.setScene(this.arena.scene)
  }
  versus(known = false) {
    const [a, b] = this.fighters
    this.mode = 'versus'
    this.offset = ''
    this.push = this.pushV = 0
    for (const f of [a, b, this.referee]) f.reset()
    this.referee.setVisible(false)
    this.move(a, this.scene)
    this.reveal(known)
    for (const f of [a, b]) {
      f.y = 0
      f.setVisible(true)
    }
    this.stage.setScene(this.scene)
  }
  reveal(known) {
    this.known = known
    this.move(this.fighters[1], known ? this.scene : this.maskScene)
    this.edgeQuad.visible = !known
  }
  // Hands the fighters and the camera back to the match show.
  leave() {
    if (!this.mode) return
    this.mode = ''
    for (const f of this.fighters) this.move(f, this.arena.scene)
    for (const f of this.fighters) f.reset()
    this.stage.camera.clearViewOffset()
  }

  // Your fighter answers the player: a quick flurry and a push of the camera.
  flurry(big = false) {
    if (this.mode === 'versus') this.pushV += 1.2 * motionScale()
    if (this.mode !== 'hub') return
    this.queue = big ? [JAB, CROSS, HEAD_KICK] : [...COMBOS[Math.floor(Math.random() * COMBOS.length)]]
    this.rest = 0
    if (this.view.st !== ATTACK) this.view.st = IDLE
    this.pushV += (big ? 2.6 : 1.1) * motionScale()
    this.arena.crowd(big ? 1 : 0.8)
    if (big) this.arena.flashes(0.7)
  }
  // The fighter shows off something new (gear, a reward).
  cheer(pose = 'BOTH_UP', seconds = 1.5) {
    if (this.mode !== 'hub') return
    this.pose = P[pose] ?? P.BOTH_UP
    this.poseT = seconds
    this.queue.length = 0
    this.view.st = IDLE
    this.arena.crowd(0.9)
  }

  shadowBox(dt) {
    const v = this.view
    v.t += dt * 30
    if (v.st === ATTACK) {
      const m = MOVES[v.move]
      if (!this.swung && v.t >= m.windup - 1) {
        this.swung = true
        if (!this.quiet) audio.play(v.move === HEAD_KICK || v.move === BODY_KICK ? 'swishHeavy' : 'swish', { gain: 0.4, pan: 0.25 })
      }
      if (v.t < m.windup + m.active + (this.queue.length ? 3 : m.recovery)) return
      v.st = IDLE
      this.rest = this.queue.length ? 0 : 0.7 + Math.random() * 1.3
    } else if (v.st !== IDLE && v.t >= v.dur) {
      v.st = IDLE
      v.vx = v.vz = 0
    }
    if ((this.rest -= dt) > 0 || v.st !== IDLE) return
    if (!this.queue.length) {
      const r = Math.random()
      if (r < 0.14 || (r < 0.28 && this.last !== 1)) {
        // Slip a punch, or cover up.
        const slip = r < 0.14
        this.last = 1
        Object.assign(v, { st: slip ? DODGING : BLOCK, t: 0, dur: slip ? 13 : 16, zone: r < 0.21 ? 0 : 2 })
        v.vx = slip ? (Math.random() < 0.5 ? -1 : 1) : 0
        this.rest = 0.5
        return
      }
      this.last = 0
      this.queue = [...COMBOS[Math.floor(Math.random() * COMBOS.length)]]
    }
    Object.assign(v, { st: ATTACK, t: 0, move: this.queue.shift(), vx: 0, vz: 0 })
    this.swung = false
  }

  // Puts one fighter-high strip of the world between y0 and y1 (fractions of the screen) and the
  // point `fx` across. Shifting the picture, not the camera, keeps everybody upright.
  frame(y0, y1, fx) {
    const cam = this.stage.camera
    const { w, h } = layout
    const { fov, tall } = LENS[this.mode]
    y1 = Math.max(y1, y0 + 0.34) // short phones: rather behind the buttons than tiny
    const dist = tall / ((y1 - y0) * 2 * Math.tan((fov * Math.PI) / 360))
    const key = `${w}|${h}|${y0.toFixed(3)}|${y1.toFixed(3)}|${fx}`
    if (key !== this.offset) {
      this.offset = key
      cam.fov = fov
      cam.aspect = w / h
      cam.setViewOffset(w, h, (0.5 - fx) * w, (0.5 - (y0 + y1) / 2) * h, w, h)
    }
    return dist
  }

  update(dt) {
    const cam = this.stage.camera
    const [a, b] = this.fighters
    this.time += dt
    const h = Math.min(dt, 0.033)
    this.pushV += (-60 * this.push - 11 * this.pushV) * h
    this.push += this.pushV * h
    const zoom = 1 - Math.max(-0.05, Math.min(0.16, this.push))
    if (this.mode === 'hub') {
      const sway = Math.sin(this.time * 0.22) * 0.42 * (motionScale() < 1 ? 0.15 : 1)
      // Turned a little toward the buttons.
      const face = layout.portrait ? 0.1 : -0.3
      this.view.fx = Math.sin(face)
      this.view.fz = Math.cos(face)
      if (this.poseT > 0) {
        this.poseT -= dt
        a.setView(null)
        a.script = { pose: this.pose, k: 10 }
        a.fx = this.view.fx
        a.fz = this.view.fz
      } else {
        this.shadowBox(dt)
        a.setView(this.view)
      }
      a.update(dt, null)
      const goal = this.aside ? 0.8 : 0.655
      this.across = Math.abs(goal - this.across) < 0.001 ? goal : this.across + (goal - this.across) * (1 - Math.exp(-9 * dt))
      const d = (layout.portrait ? this.frame((layout.topAll + (layout.h < 700 ? 62 : 70)) / layout.h, this.floor() + 0.03, layout.h < 700 ? 0.5 : 0.45) : layout.compact ? this.frame(0.04, 0.97, 0.63) : this.frame(0.13, 0.95, this.across)) * zoom
      cam.position.set(Math.sin(sway) * d, 1.12 + Math.sin(this.time * 0.31) * 0.06, Math.cos(sway) * d)
      cam.lookAt(0, 1.04, 0)
      this.effects.update(dt, cam)
      this.arena.update(dt, cam)
      return
    }
    const d = (layout.portrait ? this.frame((layout.topAll + 52) / layout.h, 0.5, 0.5) : this.frame(layout.compact ? 0.14 : 0.115, layout.compact ? 0.84 : 0.9, 0.5)) * zoom
    const half = Math.tan((LENS.versus.fov * Math.PI) / 360) * d * (layout.w / layout.h)
    const x = half * (layout.portrait ? 0.5 : 0.58)
    a.setView(null)
    b.setView(null)
    a.script = b.script = { pose: this.stance ?? P.GUARD, k: 8 }
    a.place(-x, 0, 0.22, 1)
    b.place(x, 0, -0.22, 1)
    a.update(dt, null)
    b.update(dt, null)
    cam.position.set(0, 1.06, d)
    cam.lookAt(0, 1.04, 0)
    this.backdrop.uniforms.time.value = this.time
    this.backdrop.uniforms.aspect.value = layout.w / layout.h
    if (!this.known) this.drawMask(cam)
  }

  drawMask(cam) {
    const r = this.stage.renderer
    const h = Math.min(640, Math.round(layout.h))
    const w = Math.round((h * layout.w) / layout.h)
    if (this.mask.width !== w || this.mask.height !== h) {
      this.mask.setSize(w, h)
      this.edge.uniforms.px.value.set(1 / w, 1 / h)
    }
    this.edge.uniforms.glow.value = 0.85 + 0.25 * Math.sin(this.time * 2.4)
    const alpha = r.getClearAlpha()
    const before = r.getRenderTarget()
    r.getClearColor(this.clear)
    r.setClearColor(0x000000, 0)
    r.setRenderTarget(this.mask)
    r.render(this.maskScene, cam)
    r.setRenderTarget(before)
    r.setClearColor(this.clear, alpha)
  }

  // Builds the versus shaders while nobody is waiting for them.
  warm() {
    const { renderer, camera } = this.stage
    for (const f of this.fighters) for (const o of [f.group, ...(f.gear?.hands ?? []).map((h) => h.group)]) renderer.compileAsync?.(o, camera, this.scene).catch(() => {})
    renderer.compileAsync?.(this.scene, camera).catch(() => {})
  }
}

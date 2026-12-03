import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  buildDice,
  createTray,
  shadowStamp,
  trayShadowStamp,
} from "./model.js";
import { CanvasTable } from "./canvas-table.js";
import { clamp, insideTray, TRAY } from "./config.js";

const HOME = { angle: 0.27, pitch: 0.72, zoom: 1 };
export class Stage {
  constructor(host) {
    this.host = host;
    this.camera = new THREE.OrthographicCamera(-5, 5, 3, -3, 0.1, 100);
    this.view = { ...HOME };
    this.ray = new THREE.Raycaster();
    this.box = new THREE.Box3(
      new THREE.Vector3(-0.51, -0.51, -0.51),
      new THREE.Vector3(0.51, 0.51, 0.51),
    );
    this.meshes = [];
    this.shadows = [];
    this.bodies = [];
    const canvas = document.createElement("canvas");
    const settings = {
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
    };
    let gl;
    try {
      gl =
        canvas.getContext("webgl2", settings) ||
        canvas.getContext("webgl", settings);
    } catch {}
    if (gl) {
      try {
        this.renderer = new THREE.WebGLRenderer({
          canvas,
          context: gl,
          ...settings,
        });
        this.initGL();
      } catch (error) {
        console.warn("Software rendering enabled.", error);
        this.renderer?.dispose();
        this.renderer = null;
      }
    }
    this.canvas = this.renderer ? canvas : document.createElement("canvas");
    if (!this.renderer) this.software = new CanvasTable(this.canvas);
    host.dataset.renderer = this.renderer ? "WebGL" : "Canvas 2D";
    host.append(this.canvas);
    this.canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      if (this.software) return;
      const replacement = document.createElement("canvas");
      this.canvas.replaceWith(replacement);
      this.canvas = replacement;
      host.dataset.renderer = "Canvas 2D";
      this.renderer = null;
      this.software = new CanvasTable(replacement);
      this.resize();
      this.sync(this.bodies, this.held);
    });
    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
      this.draw();
    });
    this.resizeObserver.observe(host);
    this.resize();
  }
  initGL() {
    const r = this.renderer;
    r.setClearColor(0x000000, 0);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.9;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r),
      room = new RoomEnvironment(r);
    this.environment = pmrem.fromScene(room, 0.045);
    this.scene.environment = this.environment.texture;
    room.dispose();
    pmrem.dispose();
    this.scene.add(new THREE.HemisphereLight("#fffff4", "#8c9c91", 0.84));
    const light = new THREE.DirectionalLight("#fff7df", 1.65);
    light.position.set(-3.7, 9, 4.1);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    Object.assign(light.shadow.camera, {
      left: -6,
      right: 6,
      top: 5,
      bottom: -5,
      near: 0.5,
      far: 22,
    });
    light.shadow.normalBias = 0.012;
    light.shadow.bias = -0.0005;
    this.scene.add(light);
    const rim = new THREE.DirectionalLight("#d0efff", 0.65);
    rim.position.set(4, 5, -5);
    this.scene.add(rim);
    this.tray = createTray();
    this.scene.add(this.tray.group);
    this.shadowTexture = shadowStamp();
    const occlusion = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: trayShadowStamp(),
        transparent: true,
        opacity: 0.74,
        depthWrite: false,
      }),
    );
    occlusion.rotation.x = -Math.PI / 2;
    occlusion.scale.set(8.8, 6.6, 1);
    occlusion.position.set(0.09, -0.23, 0.1);
    this.scene.add(occlusion);
  }
  configure(options, bodies) {
    this.options = { ...options };
    this.bodies = bodies;
    this.held = null;
    if (this.renderer) {
      this.tray.setSurface(options.surface);
      for (const mesh of this.meshes) {
        mesh.traverse((child) => child.material?.dispose());
        this.scene.remove(mesh);
      }
      for (const s of this.shadows) {
        s.material.dispose();
        s.geometry.dispose();
        this.scene.remove(s);
      }
      this.meshes = bodies.map(() => {
        const g = buildDice(options);
        this.scene.add(g);
        return g;
      });
      this.shadows = bodies.map(() => {
        const g = new THREE.Mesh(
          new THREE.PlaneGeometry(1, 1),
          new THREE.MeshBasicMaterial({
            map: this.shadowTexture,
            transparent: true,
            depthWrite: false,
          }),
        );
        g.rotation.x = -Math.PI / 2;
        g.renderOrder = 1;
        this.scene.add(g);
        return g;
      });
    }
    this.sync(bodies, null);
  }
  resize() {
    const { width, height } = this.host.getBoundingClientRect();
    if (!width || !height) return;
    this.width = width;
    this.height = height;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.8);
    if (this.renderer) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(width, height, false);
    } else this.software?.resize(width, height, dpr);
    this.moveCamera();
  }
  moveCamera() {
    const { angle, pitch, zoom } = this.view,
      aspect = this.width / this.height;
    const worldWidth = Math.max(8.55, 5.18 * aspect) / zoom;
    const halfH = worldWidth / aspect / 2;
    Object.assign(this.camera, {
      left: -worldWidth / 2,
      right: worldWidth / 2,
      top: halfH,
      bottom: -halfH,
    });
    const d = 14;
    this.camera.position.set(
      d * Math.cos(pitch) * Math.sin(angle),
      0.09 + d * Math.sin(pitch),
      d * Math.cos(pitch) * Math.cos(angle),
    );
    this.camera.lookAt(0, 0.09, 0);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }
  home() {
    this.view = { ...HOME };
    this.moveCamera();
    this.draw();
  }
  zoom(value) {
    this.view.zoom = clamp(value, 0.5, 2);
    this.moveCamera();
    this.draw();
    return this.view.zoom;
  }
  orbit(dx, dy) {
    this.view.angle -= dx * 0.009;
    this.view.pitch = clamp(this.view.pitch + dy * 0.006, 0.36, 1.33);
    this.moveCamera();
    this.draw();
  }
  pixelsPerLift() {
    return (
      (this.height / (this.camera.top - this.camera.bottom)) *
      Math.cos(this.view.pitch)
    );
  }
  throwVector(dx, dy) {
    const { angle } = this.view;
    return {
      x: dx * Math.cos(angle) + dy * Math.sin(angle),
      z: -dx * Math.sin(angle) + dy * Math.cos(angle),
    };
  }
  hit(clientX, clientY, touch = false) {
    const rect = this.host.getBoundingClientRect();
    this.ray.setFromCamera(
      new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((clientY - rect.top) / rect.height) * 2,
      ),
      this.camera,
    );
    let picked = null,
      min = Infinity;
    this.bodies.forEach((b, i) => {
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3().copy(b.position),
        new THREE.Quaternion().copy(b.quaternion),
        new THREE.Vector3(1, 1, 1),
      );
      const ray = this.ray.ray.clone().applyMatrix4(m.clone().invert());
      const p = ray.intersectBox(this.box, new THREE.Vector3());
      if (p) {
        const d = p.applyMatrix4(m).distanceTo(this.ray.ray.origin);
        if (d < min) {
          picked = i;
          min = d;
        }
      }
    });
    if (picked === null && touch) {
      let nearest = 24;
      this.bodies.forEach((body, i) => {
        const p = new THREE.Vector3().copy(body.position).project(this.camera);
        const x = rect.left + ((p.x + 1) * rect.width) / 2;
        const y = rect.top + ((1 - p.y) * rect.height) / 2;
        const d = Math.hypot(clientX - x, clientY - y);
        if (d < nearest) {
          nearest = d;
          picked = i;
        }
      });
    }
    return picked;
  }
  sync(bodies, held) {
    this.bodies = bodies;
    this.held = held;
    if (this.renderer)
      bodies.forEach((b, i) => {
        const m = this.meshes[i];
        if (!m) return;
        m.position.copy(b.position);
        m.quaternion.copy(b.quaternion);
        if (held?.index === i) m.position.y += held.height;
        const groundY = insideTray(b.position.x, b.position.z, TRAY.outer)
          ? 0
          : TRAY.base;
        const lift = Math.max(0, m.position.y - groundY - 0.5),
          s = this.shadows[i],
          size = 1.53 + lift * 0.3;
        s.scale.set(size, size, 1);
        s.position.set(
          b.position.x + 0.045 + 0.1 * lift,
          groundY + 0.009,
          b.position.z - 0.02 - 0.06 * lift,
        );
        s.material.opacity = 0.59 / (1 + lift * 1.5);
      });
    this.draw();
  }
  draw() {
    if (!this.options || !this.width) return;
    if (this.renderer) this.renderer.render(this.scene, this.camera);
    else this.software.draw(this.camera, this.options, this.bodies, this.held);
  }
}

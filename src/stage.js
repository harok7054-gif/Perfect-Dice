import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  buildDice,
  createTray,
  shadowStamp,
  trayShadowStamp,
  trayVisualScale,
  surfaceTexture,
} from "./model.js";
import { CanvasTable } from "./canvas-table.js";
import { clamp, footprint, EDGES, TRAY } from "./config.js";

import { KEY_LIGHT, ShadowMask, shadowCenter, shadowState } from "./shadows.js";
import { createYachtCup } from "./yacht-cup.js";
import { YACHT_KEY_LIGHT, createYachtTable } from "./yacht-table-model.js";
import { insideYacht, yachtFootprint } from "./yacht-geometry.js";
import { textureTile } from "./textures.js";

const HOME = { angle: 0.27, pitch: 0.72, zoom: 1 };
const YACHT_HOME = { angle: 0, pitch: 1.47, zoom: 1 };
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
    r.localClippingEnabled = true;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r),
      room = new RoomEnvironment(r);
    this.environment = pmrem.fromScene(room, 0.045);
    this.scene.environment = this.environment.texture;
    room.dispose();
    pmrem.dispose();
    this.fill = new THREE.HemisphereLight("#fffff4", "#8c9c91", 0.84);
    this.scene.add(this.fill);
    const light = new THREE.DirectionalLight("#fff7df", 1.65);
    this.keyLight = light;
    light.position.set(...KEY_LIGHT);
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
    this.rimLight = rim;
    rim.position.set(4, 5, -5);
    this.scene.add(rim);
    this.tray = createTray();
    this.scene.add(this.tray.group);
    this.shadowTexture = shadowStamp();
    this.shadowPlane = new THREE.PlaneGeometry(1, 1);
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
    this.scene.add(occlusion);
    this.trayOcclusion = occlusion;
  }
  configure(options, bodies) {
    const yacht = options.trayStyle === "yacht";
    if (yacht !== Boolean(this.isYacht))
      this.view = { ...(yacht ? YACHT_HOME : HOME) };
    this.isYacht = yacht;
    this.lightVector = yacht ? YACHT_KEY_LIGHT : KEY_LIGHT;
    this.options = { ...options };
    this.bodies = bodies;
    this.held = null;
    this.trayScale = trayVisualScale(options.trayStyle);
    if (yacht && !this.woodBackground) {
      const url = textureTile("table-oak").toDataURL("image/jpeg", 0.87);
      this.host
        .closest("#yacht-screen")
        ?.style.setProperty("--yacht-wood", 'url("' + url + '")');
      this.woodBackground = true;
    }
    if (!yacht) this.setCup(null, false);
    if (this.width) this.moveCamera();
    if (this.renderer) {
      this.tray.group.visible = this.trayOcclusion.visible = !yacht;
      if (!yacht) this.tray.setSurface(options.surface);
      if (yacht && !this.yachtTable) {
        this.yachtTable = createYachtTable(surfaceTexture("yacht-felt"));
        this.scene.add(this.yachtTable);
        this.deskShadow = new THREE.Mesh(
          new THREE.PlaneGeometry(70, 70),
          new THREE.ShadowMaterial({
            color: 0x291509,
            opacity: 0.47,
            depthWrite: false,
          }),
        );
        this.deskShadow.rotation.x = -Math.PI / 2;
        this.deskShadow.position.y = -0.495;
        this.deskShadow.receiveShadow = true;
        this.scene.add(this.deskShadow);
      }
      if (this.yachtTable)
        this.yachtTable.visible = this.deskShadow.visible = yacht;
      this.keyLight.position.set(...this.lightVector);
      this.renderer.shadowMap.type = yacht
        ? THREE.PCFShadowMap
        : THREE.PCFSoftShadowMap;
      this.keyLight.shadow.radius = yacht ? 3 : 1;
      this.keyLight.intensity = yacht ? 2.15 : 1.65;
      this.keyLight.color.set(yacht ? "#fff3df" : "#fff7df");
      this.fill.intensity = yacht ? 0.97 : 0.84;
      this.fill.groundColor.set(yacht ? "#a48778" : "#8c9c91");
      this.rimLight.intensity = yacht ? 0.4 : 0.65;
      this.rimLight.color.set(yacht ? "#ebe9e2" : "#d0efff");
      const scale = this.trayScale;
      this.tray.group.scale.copy(scale);
      this.trayOcclusion.scale.set(8.8 * scale.x, 6.6 * scale.z, 1);
      this.trayOcclusion.position.set(
        0.09 * scale.x,
        -0.23 * scale.y,
        0.1 * scale.z,
      );
      const floor = yacht ? yachtFootprint(0.001) : footprint(0.001);
      // The rounded, opaque shell already occludes the small corner regions.
      // Four uniforms suffice for the additional transparent die shadow stamp.
      const xmax = yacht && Math.max(...floor.map((p) => p[0])),
        zmax = yacht && Math.max(...floor.map((p) => p[1]));
      const outline = yacht
        ? [
            [-xmax, -zmax],
            [xmax, -zmax],
            [xmax, zmax],
            [-xmax, zmax],
          ]
        : floor.map(([x, z]) => [x * scale.x, z * scale.z]);
      this.floorClip = outline.map(([x, z], i) => {
        const [u, v] = outline[(i + 1) % outline.length];
        const normal = new THREE.Vector3(z - v, 0, u - x).normalize();
        return new THREE.Plane(normal, -normal.x * x - normal.z * z);
      });
      for (const mesh of this.meshes) {
        mesh.traverse((child) => child.material?.dispose());
        this.scene.remove(mesh);
      }
      for (const s of this.shadows) {
        for (const m of [s.floor, s.desk, s.contact]) {
          m.material.dispose();
          this.scene.remove(m);
        }
        s.texture.dispose();
      }
      this.meshes = bodies.map((b) => {
        const g = buildDice(options);
        g.scale.setScalar(b.side);
        this.scene.add(g);
        return g;
      });
      const plane = (map, clip = null) => {
        const mesh = new THREE.Mesh(
          this.shadowPlane,
          new THREE.MeshBasicMaterial({
            map,
            transparent: true,
            depthWrite: false,
            clippingPlanes: clip,
            toneMapped: false,
          }),
        );
        mesh.rotation.x = -Math.PI / 2;
        mesh.renderOrder = 1;
        this.scene.add(mesh);
        return mesh;
      };
      this.shadows = bodies.map(() => {
        const mask = new ShadowMask(this.lightVector, yacht ? 0.12 : 0.055),
          texture = new THREE.CanvasTexture(mask.canvas);
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;
        return {
          mask,
          texture,
          floor: plane(texture, this.floorClip),
          desk: plane(texture),
          contact: plane(this.shadowTexture),
        };
      });
    }
    this.sync(bodies, null);
  }
  setCup(pose, redraw = true) {
    this.cupPose = pose;
    if (this.renderer) {
      if (pose && !this.cupMesh) {
        this.cupMesh = createYachtCup();
        this.scene.add(this.cupMesh);
      }
      if (this.cupMesh) {
        this.cupMesh.visible = Boolean(pose);
        if (pose) {
          this.cupMesh.position.set(pose.x, pose.y, pose.z);
          this.cupMesh.rotation.z = pose.tilt;
          this.cupMesh.scale.setScalar(pose.scale ?? 1);
        }
      }
    }
    if (redraw) this.draw();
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
    const worldWidth =
      (this.isYacht
        ? Math.max(10.22, 8.78 * aspect)
        : Math.max(8.55, 5.18 * aspect)) / zoom;
    const halfH = worldWidth / aspect / 2;
    this.halfHeight = halfH;
    Object.assign(this.camera, {
      left: -worldWidth / 2,
      right: worldWidth / 2,
      top: halfH,
      bottom: -halfH,
    });
    const d = 14;
    const target = this.isYacht ? [0.16, 0.28, -0.43] : [0, 0.09, 0];
    this.camera.position.set(
      target[0] + d * Math.cos(pitch) * Math.sin(angle),
      target[1] + d * Math.sin(pitch),
      target[2] + d * Math.cos(pitch) * Math.cos(angle),
    );
    this.camera.lookAt(...target);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }
  home() {
    this.view = { ...(this.isYacht ? YACHT_HOME : HOME) };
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
  projectToHost(x, y, z) {
    const point = new THREE.Vector3(x, y, z).project(this.camera);
    return [(point.x + 1) / 2, (1 - point.y) / 2];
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
      if (b.hidden) return;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3().copy(b.position),
        new THREE.Quaternion().copy(b.quaternion),
        new THREE.Vector3(b.side, b.side, b.side),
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
        if (body.hidden) return;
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
        const s = this.shadows[i];
        m.visible = s.floor.visible = s.desk.visible = !b.hidden;
        if (b.hidden) {
          s.contact.visible = false;
          return;
        }
        m.position.copy(b.position);
        m.quaternion.copy(b.quaternion);
        m.scale.setScalar(b.side);
        if (held?.index === i) m.position.y += held.height;
        if (b.inCup || b.racked) {
          // The real cup lining and rack seats themselves receive mapped shadows.
          s.floor.visible = s.desk.visible = s.contact.visible = false;
          return;
        }
        const p = m.position;
        const state = shadowState(
          p,
          b.side,
          this.options.material === "clear",
          this.trayScale,
          this.isYacht
            ? insideYacht(p.x, p.z)
              ? 0
              : TRAY.base * this.trayScale.y
            : undefined,
        );
        if (
          s.mask.update(
            b.quaternion,
            EDGES[this.options.shape].radius,
            state.gap,
          )
        )
          s.texture.needsUpdate = true;
        for (const [mesh, y] of [
          [s.floor, 0],
          [s.desk, TRAY.base * this.trayScale.y],
        ]) {
          const center = shadowCenter(p, y, this.lightVector);
          mesh.position.set(center.x, y + 0.006, center.z);
          mesh.scale.set(state.span, state.span, 1);
          // Opaque dice also cast the directional light's shadow map.
          mesh.material.opacity =
            state.opacity *
            (this.options.material === "clear" ? 1 : 0.68) *
            (this.isYacht ? 0.46 : 1);
        }
        s.contact.material.clippingPlanes =
          state.groundY === 0 ? this.floorClip : null;
        s.contact.position.set(p.x, state.groundY + 0.009, p.z);
        s.contact.scale.set(state.contactSpan, state.contactSpan, 1);
        s.contact.material.opacity =
          state.contactOpacity * (this.isYacht ? 0.57 : 1);
        s.contact.visible = state.contactOpacity > 0.01;
      });
    this.draw();
  }
  draw() {
    if (!this.options || !this.width) return;
    // Leave the chosen zoom and orbit intact. Raise the framing only when a
    // high-flying die would otherwise disappear through the top of the canvas.
    const { angle, pitch } = this.view;
    let shift = 0;
    if (!this.isYacht)
      for (const [i, b] of this.bodies.entries()) {
        if (b.hidden) continue;
        const y =
          b.position.y + (this.held?.index === i ? this.held.height : 0);
        const depth =
          b.position.x * Math.sin(angle) + b.position.z * Math.cos(angle);
        const top =
          (y - 0.09) * Math.cos(pitch) -
          depth * Math.sin(pitch) +
          0.84 * b.side;
        const lift = Math.max(0, y - b.side / 2 - 0.15);
        shift = Math.max(shift, Math.min(lift, top - this.halfHeight * 0.88));
      }
    if (Math.abs(this.camera.top - this.halfHeight - shift) > 0.00001) {
      this.camera.top = this.halfHeight + shift;
      this.camera.bottom = -this.halfHeight + shift;
      this.camera.updateProjectionMatrix();
    }
    if (this.renderer) this.renderer.render(this.scene, this.camera);
    else
      this.software.draw(
        this.camera,
        this.options,
        this.bodies,
        this.held,
        this.cupPose,
      );
  }
}

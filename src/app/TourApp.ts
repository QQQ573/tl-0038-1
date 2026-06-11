// 大熊猫兽舍漫游应用主体，负责场景装配、主循环、UI 协调与 FacilityGuide 管理
import * as THREE from 'three';
import { PLAYER, INFO_POINTS } from '../config';
import type { DeviceType, InfoPointData } from '../types';
import { SceneManager } from '../core/SceneManager';
import { CollisionSystem } from '../core/CollisionSystem';
import { FPSController } from '../core/FPSController';
import { MobileController } from '../core/MobileController';
import { FacilityGuide } from '../core/FacilityGuide';
import { Enclosure } from '../scene/Enclosure';
import { ClimbingFrame } from '../scene/ClimbingFrame';
import { WaterPool } from '../scene/WaterPool';
import { EnclosureDoor } from '../scene/EnclosureDoor';
import { RestPlatform } from '../scene/RestPlatform';
import { FeedingArea } from '../scene/FeedingArea';
import { InfoPoints } from '../scene/InfoPoints';
import { Panda } from '../scene/Panda';
import { StartScreen } from '../ui/StartScreen';
import { HUD } from '../ui/HUD';
import { InfoPanel } from '../ui/InfoPanel';
import { InputRouter } from './InputRouter';

export class TourApp {
  private container: HTMLElement;
  private deviceType: DeviceType;
  private sceneMgr: SceneManager;
  private collision: CollisionSystem;
  private controller: FPSController;
  private mobileCtrl: MobileController | null = null;
  private infoPoints!: InfoPoints;
  private waterPool!: WaterPool;
  private panda1!: Panda;
  private panda2!: Panda;
  private startScreen!: StartScreen;
  private hud!: HUD;
  private infoPanel!: InfoPanel;
  private inputRouter!: InputRouter;
  private started = false;
  private facilityGuide: FacilityGuide | null = null;
  private animationId: number | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.deviceType = this.detectDevice();
    this.sceneMgr = new SceneManager(container);
    this.collision = new CollisionSystem();
    this.controller = new FPSController(this.sceneMgr.camera, this.sceneMgr.renderer.domElement, this.collision);

    if (this.deviceType === 'mobile') {
      this.mobileCtrl = new MobileController(container, this.controller);
    }

    this.infoPoints = new InfoPoints();
    this.setupScene();
    this.setupCamera();

    this.startScreen = new StartScreen(container, this.deviceType);
    this.hud = new HUD(container, this.deviceType);
    this.infoPanel = new InfoPanel(container);

    this.inputRouter = new InputRouter(
      this.deviceType,
      this.sceneMgr.renderer.domElement,
      container,
      {
        isStarted: () => this.started,
        isPanelVisible: () => this.infoPanel.isVisible(),
        isPointerLocked: () => document.pointerLockElement === this.sceneMgr.renderer.domElement,
        requestLock: () => this.controller.requestLock(),
        pickInfoPoint: (nx, ny) => this.pickInfoPoint(nx, ny),
        getCenterInfoPoint: (maxDist) => this.infoPoints.getClosestToCenter(this.sceneMgr.camera, maxDist),
        openInfo: (data) => this.openInfo(data),
        isTouchInJoystickArea: (touch) => this.isTouchInJoystickArea(touch)
      }
    );

    this.setupCallbacks();
    this.loadFacilityGuide();
    this.mountDebug();
  }

  private detectDevice(): DeviceType {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    ) || ('ontouchstart' in window && window.innerWidth < 900)
      ? 'mobile'
      : 'desktop';
  }

  private setupScene(): void {
    const enclosure = new Enclosure(this.collision);
    const climbingFrame = new ClimbingFrame(this.collision);
    this.waterPool = new WaterPool(this.collision);
    const enclosureDoor = new EnclosureDoor(this.collision);
    const restPlatform = new RestPlatform(this.collision);
    const feedingArea = new FeedingArea(this.collision);

    this.panda1 = new Panda(new THREE.Vector3(2, 0, 0), Math.PI * 0.3);
    this.panda2 = new Panda(new THREE.Vector3(-3, 0, 2.5), -Math.PI * 0.5);
    this.panda2.group.scale.setScalar(0.85);

    this.sceneMgr.scene.add(
      enclosure.group,
      climbingFrame.group,
      this.waterPool.group,
      enclosureDoor.group,
      restPlatform.group,
      feedingArea.group,
      this.infoPoints.group,
      this.panda1.group,
      this.panda2.group
    );
  }

  private setupCamera(): void {
    this.sceneMgr.camera.position.copy(PLAYER.INITIAL_POS);
    this.sceneMgr.camera.lookAt(0, PLAYER.HEIGHT, 0);
  }

  private setupCallbacks(): void {
    this.controller.onPointerLockChange = (locked) => {
      if (!this.started) return;
      this.hud.setCrosshairVisible(locked);
    };

    this.hud.onReset = () => {
      this.resetPosition();
      if (this.facilityGuide) {
        this.facilityGuide.getTracker().reset();
      }
    };

    this.startScreen.setOnStart(() => {
      this.started = true;
      if (this.deviceType === 'desktop') {
        this.controller.requestLock();
      } else if (this.mobileCtrl) {
        this.mobileCtrl.enable();
      }
      this.startAnimate();
    });
  }

  private loadFacilityGuide(): void {
    FacilityGuide.load(this.sceneMgr.scene, this.sceneMgr.camera, this.container)
      .then((guide) => {
        this.facilityGuide = guide;
        this.facilityGuide.onReset = () => {
          this.resetPosition();
        };
      })
      .catch((err) => {
        console.warn('Failed to load guide route:', err);
      });
  }

  private resetPosition(): void {
    this.controller.reset(PLAYER.INITIAL_POS.clone());
    this.sceneMgr.camera.lookAt(0, PLAYER.HEIGHT, 0);
    if (this.deviceType === 'desktop') this.controller.requestLock();
  }

  private openInfo(data: InfoPointData): void {
    this.infoPanel.show(data);
    if (this.facilityGuide) {
      this.facilityGuide.markPanelOpened(data.id);
    }
    if (this.deviceType === 'desktop') this.controller.exitLock();
  }

  private pickInfoPoint(nx: number, ny: number): InfoPointData | null {
    const hit = this.infoPoints.pick(this.sceneMgr.camera, nx, ny);
    if (!hit) return null;
    const maxDist = this.deviceType === 'desktop' ? 8 : 6;
    if (hit.distance >= maxDist) return null;
    return hit.data;
  }

  private isTouchInJoystickArea(touch: Touch): boolean {
    if (!this.mobileCtrl) return false;
    return touch.clientX < window.innerWidth * 0.4 && touch.clientY > window.innerHeight * 0.6;
  }

  private startAnimate(): void {
    const animate = () => {
      this.animationId = requestAnimationFrame(animate);
      const delta = Math.min(this.sceneMgr.getDelta(), 0.05);
      const time = this.sceneMgr.getElapsed();

      if (this.started) {
        this.controller.update(delta);
        this.infoPoints.update(time);
        this.waterPool.update(time);
        this.panda1.update(time, delta);
        this.panda2.update(time, delta);
        this.hud.updateFPS(delta);

        if (this.facilityGuide) {
          const yaw = this.controller.state.yaw;
          this.facilityGuide.update(
            {
              x: this.sceneMgr.camera.position.x,
              y: this.sceneMgr.camera.position.y,
              z: this.sceneMgr.camera.position.z
            },
            yaw,
            delta,
            time
          );
        }

        if (this.deviceType === 'desktop' && !this.infoPanel.isVisible()) {
          const hover = this.infoPoints.getClosestToCenter(this.sceneMgr.camera, 4);
          if (hover) {
            this.hud.showTooltip(`点击 / 按 E 查看「${hover.title}」`);
          } else {
            this.hud.hideTooltip();
          }
        }
      }

      this.sceneMgr.render();
    };
    animate();
  }

  private mountDebug(): void {
    (window as any).__DEBUG__ = {
      sceneMgr: this.sceneMgr,
      controller: this.controller,
      collision: this.collision,
      facilityGuide: () => this.facilityGuide,
      getTriangles: () => {
        let count = 0;
        this.sceneMgr.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.geometry) {
            const pos = obj.geometry.attributes.position;
            if (pos) count += pos.count / 3;
          }
        });
        return Math.round(count);
      },
      INFO_POINTS
    };
  }

  dispose(): void {
    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId);
    }
    this.inputRouter.dispose();
  }
}

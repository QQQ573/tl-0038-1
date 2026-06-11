// 统一封装桌面/移动端交互输入路由，将原始输入事件转化为语义化业务回调
import type { DeviceType, InfoPointData } from '../types';

export interface InputRouterHandlers {
  isStarted: () => boolean;
  isPanelVisible: () => boolean;
  isPointerLocked: () => boolean;
  requestLock: () => void;
  pickInfoPoint: (nx: number, ny: number) => InfoPointData | null;
  getCenterInfoPoint: (maxDistance: number) => InfoPointData | null;
  openInfo: (data: InfoPointData) => void;
  isTouchInJoystickArea?: (touch: Touch) => boolean;
}

export class InputRouter {
  private deviceType: DeviceType;
  private canvas: HTMLCanvasElement;
  private container: HTMLElement;
  private handlers: InputRouterHandlers;
  private pointerDownPos = { x: 0, y: 0, t: 0 };
  private boundDesktopKeydown = this.handleDesktopKeydown.bind(this);
  private boundMouseDown = this.handleMouseDown.bind(this);
  private boundMouseUp = this.handleMouseUp.bind(this);
  private boundTouchEnd = this.handleTouchEnd.bind(this);

  constructor(
    deviceType: DeviceType,
    canvas: HTMLCanvasElement,
    container: HTMLElement,
    handlers: InputRouterHandlers
  ) {
    this.deviceType = deviceType;
    this.canvas = canvas;
    this.container = container;
    this.handlers = handlers;
    this.bindEvents();
  }

  private bindEvents(): void {
    if (this.deviceType === 'desktop') {
      document.addEventListener('keydown', this.boundDesktopKeydown);
      this.canvas.addEventListener('mousedown', this.boundMouseDown);
      this.canvas.addEventListener('mouseup', this.boundMouseUp);
    }
    this.container.addEventListener('touchend', this.boundTouchEnd, { passive: true });
  }

  private handleDesktopKeydown(e: KeyboardEvent): void {
    if (!this.handlers.isStarted() || this.handlers.isPanelVisible()) return;
    if (e.code === 'KeyE' || e.code === 'Space') {
      const hit = this.handlers.getCenterInfoPoint(5);
      if (hit) {
        this.handlers.openInfo(hit);
      }
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    if (!this.handlers.isStarted()) return;
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
    this.pointerDownPos.t = performance.now();
  }

  private handleMouseUp(e: MouseEvent): void {
    if (!this.handlers.isStarted()) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    const dt = performance.now() - this.pointerDownPos.t;
    const isClick = Math.sqrt(dx * dx + dy * dy) < 5 && dt < 300;
    if (!isClick) return;

    if (this.handlers.isPanelVisible()) return;

    if (this.handlers.isPointerLocked()) {
      const hit = this.handlers.getCenterInfoPoint(5);
      if (hit) {
        this.handlers.openInfo(hit);
      }
    } else {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = -(e.clientY / window.innerHeight) * 2 + 1;
      const hit = this.handlers.pickInfoPoint(nx, ny);
      if (hit) {
        this.handlers.openInfo(hit);
        return;
      }
      this.handlers.requestLock();
    }
  }

  private handleTouchEnd(e: TouchEvent): void {
    if (!this.handlers.isStarted() || this.handlers.isPanelVisible()) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    if (this.handlers.isTouchInJoystickArea?.(touch)) {
      return;
    }
    const nx = (touch.clientX / window.innerWidth) * 2 - 1;
    const ny = -(touch.clientY / window.innerHeight) * 2 + 1;
    const hit = this.handlers.pickInfoPoint(nx, ny);
    if (hit) {
      this.handlers.openInfo(hit);
    }
  }

  dispose(): void {
    if (this.deviceType === 'desktop') {
      document.removeEventListener('keydown', this.boundDesktopKeydown);
      this.canvas.removeEventListener('mousedown', this.boundMouseDown);
      this.canvas.removeEventListener('mouseup', this.boundMouseUp);
    }
    this.container.removeEventListener('touchend', this.boundTouchEnd);
  }
}

// 应用启动入口，负责 DOM 容器获取与 TourApp 实例化
import './styles/main.css';
import { TourApp } from './app/TourApp';

const container = document.getElementById('app');
if (container) {
  new TourApp(container);
}

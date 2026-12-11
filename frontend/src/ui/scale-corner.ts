// The corner under the price axis: A (auto: fit the axis to the visible bars),
// L (log scale) and a clock (the time left in the current bar, under the last
// price). It sits in the empty square where the price and time axes meet and
// follows their sizes.

import type { IChartApi } from 'lightweight-charts';
import { icon } from './icons';

export interface ScaleState {
  auto: boolean;
  log: boolean;
  countdown: boolean;
}

export interface ScaleHandlers {
  onAuto(on: boolean): void;
  onLog(on: boolean): void;
  onCountdown(on: boolean): void;
}

export class ScaleCorner {
  readonly element = document.createElement('div');
  private readonly auto: HTMLButtonElement;
  private readonly log: HTMLButtonElement;
  private readonly countdown: HTMLButtonElement;

  constructor(
    private readonly chart: IChartApi,
    handlers: ScaleHandlers,
  ) {
    this.element.className = 'scale-corner';
    const button = (content: string | SVGSVGElement, title: string, onClick: (on: boolean) => void) => {
      const element = document.createElement('button');
      element.append(content);
      element.title = title;
      element.addEventListener('click', () => onClick(!element.classList.contains('active')));
      this.element.append(element);
      return element;
    };
    this.auto = button('A', 'Auto: fit the price axis to the visible bars', handlers.onAuto);
    this.log = button('L', 'Logarithmic price scale', handlers.onLog);
    this.countdown = button(icon('clock'), 'Time left in the current bar, under the last price', handlers.onCountdown);
    chart.timeScale().subscribeSizeChange(() => this.place());
    requestAnimationFrame(() => this.place());
  }

  set(state: ScaleState): void {
    this.auto.classList.toggle('active', state.auto);
    this.log.classList.toggle('active', state.log);
    this.countdown.classList.toggle('active', state.countdown);
  }

  /** Fill the corner: as wide as the price axis, as tall as the time axis. */
  place(): void {
    this.element.style.width = `${this.chart.priceScale('right').width()}px`;
    this.element.style.height = `${this.chart.timeScale().height()}px`;
  }
}

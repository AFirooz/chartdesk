// Every indicator script, in the order of the Indicators menu: the three from
// before F10 first, then the rest by name.

import type { ScriptDef } from '../script';
import lsma from './lsma';
import smma from './smma';
import ichimoku from './ichimoku';
import accelerationBands from './acceleration-bands';
import alligator from './alligator';
import alma from './alma';
import bollinger from './bollinger';
import chandeKrollStop from './chande-kroll-stop';
import chandelierExit from './chandelier-exit';
import dema from './dema';
import dma from './dma';
import donchian from './donchian';
import ema from './ema';
import frama from './frama';
import gannHilo from './gann-hilo';
import hma from './hma';
import htTrendline from './ht-trendline';
import kama from './kama';
import keltner from './keltner';
import mama from './mama';
import mcginley from './mcginley';
import psar from './psar';
import rma from './rma';
import sma from './sma';
import sma15 from './sma15';
import superSmoother from './super-smoother';
import supertrend from './supertrend';
import t3 from './t3';
import tema from './tema';
import trima from './trima';
import vidya from './vidya';
import volatilityStop from './volatility-stop';
import vwma from './vwma';
import wma from './wma';
import zlema from './zlema';

const first = [lsma, smma, ichimoku];
const rest: ScriptDef[] = [
  accelerationBands,
  alligator,
  alma,
  bollinger,
  chandeKrollStop,
  chandelierExit,
  dema,
  dma,
  donchian,
  ema,
  frama,
  gannHilo,
  hma,
  htTrendline,
  kama,
  keltner,
  mama,
  mcginley,
  psar,
  rma,
  sma,
  sma15,
  superSmoother,
  supertrend,
  t3,
  tema,
  trima,
  vidya,
  volatilityStop,
  vwma,
  wma,
  zlema,
];

export const SCRIPTS: ScriptDef[] = [
  ...first,
  ...rest.sort((a, b) => a.name.localeCompare(b.name)),
];

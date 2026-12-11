// Every indicator script, in the order of the Indicators menu: the three from
// before F10 first, then the rest by name.

import type { ScriptDef } from '../script';
import lsma from './lsma';
import smma from './smma';
import ichimoku from './ichimoku';
import accelerationBands from './acceleration-bands';
import acceleratorOscillator from './accelerator-oscillator';
import accumulationDistribution from './accumulation-distribution';
import adx from './adx';
import adxr from './adxr';
import alligator from './alligator';
import alma from './alma';
import apo from './apo';
import aroon from './aroon';
import atr from './atr';
import awesomeOscillator from './awesome-oscillator';
import balanceOfPower from './balance-of-power';
import bollinger from './bollinger';
import bollingerWidth from './bollinger-width';
import cci from './cci';
import centerOfGravity from './center-of-gravity';
import cfo from './cfo';
import chaikinMoneyFlow from './chaikin-money-flow';
import chaikinOscillator from './chaikin-oscillator';
import chaikinVolatility from './chaikin-volatility';
import chandeKrollStop from './chande-kroll-stop';
import chandelierExit from './chandelier-exit';
import choppiness from './choppiness';
import cmo from './cmo';
import connorsRsi from './connors-rsi';
import coppock from './coppock';
import dema from './dema';
import demarker from './demarker';
import derivativeOscillator from './derivative-oscillator';
import disparityIndex from './disparity-index';
import dma from './dma';
import donchian from './donchian';
import dpo from './dpo';
import dx from './dx';
import easeOfMovement from './ease-of-movement';
import efficiencyRatio from './efficiency-ratio';
import elderRay from './elder-ray';
import ema from './ema';
import fisherTransform from './fisher-transform';
import forceIndex from './force-index';
import frama from './frama';
import gannHilo from './gann-hilo';
import gapo from './gapo';
import hma from './hma';
import htTrendline from './ht-trendline';
import ibs from './ibs';
import imi from './imi';
import iqr from './iqr';
import kama from './kama';
import keltner from './keltner';
import klinger from './klinger';
import kst from './kst';
import laguerreRsi from './laguerre-rsi';
import macd from './macd';
import mad from './mad';
import mama from './mama';
import massIndex from './mass-index';
import mcginley from './mcginley';
import mfi from './mfi';
import momentumScript from './momentum';
import natr from './natr';
import nvi from './nvi';
import obv from './obv';
import percentB from './percent-b';
import pgo from './pgo';
import pmo from './pmo';
import ppo from './ppo';
import premierStochastic from './premier-stochastic';
import projectionOscillator from './projection-oscillator';
import psar from './psar';
import psychologicalLine from './psychological-line';
import pvi from './pvi';
import pvo from './pvo';
import pvt from './pvt';
import qqe from './qqe';
import qstick from './qstick';
import randomWalkIndex from './random-walk-index';
import rci from './rci';
import rei from './rei';
import relativeVolatilityIndex from './relative-volatility-index';
import relativeVolume from './relative-volume';
import rma from './rma';
import rmi from './rmi';
import roc from './roc';
import rogersSatchell from './rogers-satchell';
import rsi from './rsi';
import rvgi from './rvgi';
import sma from './sma';
import sma15 from './sma15';
import smi from './smi';
import stc from './stc';
import stochastic from './stochastic';
import stochasticRsi from './stochastic-rsi';
import superSmoother from './super-smoother';
import supertrend from './supertrend';
import t3 from './t3';
import tema from './tema';
import trima from './trima';
import trix from './trix';
import trueRange from './true-range';
import tsi from './tsi';
import ttmSqueeze from './ttm-squeeze';
import ulcerIndex from './ulcer-index';
import ultimateOscillator from './ultimate-oscillator';
import vhf from './vhf';
import vidya from './vidya';
import volatilityStop from './volatility-stop';
import volumeScript from './volume';
import volumeRoc from './volume-roc';
import vortex from './vortex';
import vwma from './vwma';
import waddahAttar from './waddah-attar';
import wavetrend from './wavetrend';
import williamsAd from './williams-ad';
import williamsR from './williams-r';
import wma from './wma';
import zlema from './zlema';
import zscore from './zscore';

const first = [lsma, smma, ichimoku];
const rest: ScriptDef[] = [
  accelerationBands,
  acceleratorOscillator,
  accumulationDistribution,
  adx,
  adxr,
  alligator,
  alma,
  apo,
  aroon,
  atr,
  awesomeOscillator,
  balanceOfPower,
  bollinger,
  bollingerWidth,
  cci,
  centerOfGravity,
  cfo,
  chaikinMoneyFlow,
  chaikinOscillator,
  chaikinVolatility,
  chandeKrollStop,
  chandelierExit,
  choppiness,
  cmo,
  connorsRsi,
  coppock,
  dema,
  demarker,
  derivativeOscillator,
  disparityIndex,
  dma,
  donchian,
  dpo,
  dx,
  easeOfMovement,
  efficiencyRatio,
  elderRay,
  ema,
  fisherTransform,
  forceIndex,
  frama,
  gannHilo,
  gapo,
  hma,
  htTrendline,
  ibs,
  imi,
  iqr,
  kama,
  keltner,
  klinger,
  kst,
  laguerreRsi,
  macd,
  mad,
  mama,
  massIndex,
  mcginley,
  mfi,
  momentumScript,
  natr,
  nvi,
  obv,
  percentB,
  pgo,
  pmo,
  ppo,
  premierStochastic,
  projectionOscillator,
  psar,
  psychologicalLine,
  pvi,
  pvo,
  pvt,
  qqe,
  qstick,
  randomWalkIndex,
  rci,
  rei,
  relativeVolatilityIndex,
  relativeVolume,
  rma,
  rmi,
  roc,
  rogersSatchell,
  rsi,
  rvgi,
  sma,
  sma15,
  smi,
  stc,
  stochastic,
  stochasticRsi,
  superSmoother,
  supertrend,
  t3,
  tema,
  trima,
  trix,
  trueRange,
  tsi,
  ttmSqueeze,
  ulcerIndex,
  ultimateOscillator,
  vhf,
  vidya,
  volatilityStop,
  volumeScript,
  volumeRoc,
  vortex,
  vwma,
  waddahAttar,
  wavetrend,
  williamsAd,
  williamsR,
  wma,
  zlema,
  zscore,
];

export const SCRIPTS: ScriptDef[] = [
  ...first,
  ...rest.sort((a, b) => a.name.localeCompare(b.name)),
];

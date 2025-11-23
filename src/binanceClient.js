import { Spot } from '@binance/connector';
import { isSimulation, currentMode } from './modes.js';
import logger from './logger.js';

let client = null;

/**
 * Ініціалізує клієнт Binance API
 * @returns {Promise<Spot>} Клієнт Binance API
 */
export const initializeBinanceClient = async () => {
  if (client) {
    return client;
  }

  const mode = currentMode();
  const apiKey = process.env.BINANCE_API_KEY;
  const apiSecret = process.env.BINANCE_API_SECRET;

  if (!apiKey || !apiSecret) {
    throw new Error('API keys are not set in environment variables');
  }

  // Створюємо клієнт з відповідними налаштуваннями
  client = new Spot(apiKey, apiSecret, {
    baseURL: mode === 'testnet' ? 'https://testnet.binance.vision' : 'https://api.binance.com'
  });

  logger.info(`Binance client initialized in ${mode} mode`);
  return client;
};

// Mock дані для симуляції
const mockData = {
  exchangeInfo: {
    symbols: [
      { symbol: 'BTCUSDT', status: 'TRADING', quoteAsset: 'USDT', filters: [{filterType: 'PRICE_FILTER', tickSize: '0.01'}] },
      { symbol: 'ETHUSDT', status: 'TRADING', quoteAsset: 'USDT', filters: [{filterType: 'PRICE_FILTER', tickSize: '0.01'}] },
      { symbol: 'BNBUSDT', status: 'TRADING', quoteAsset: 'USDT', filters: [{filterType: 'PRICE_FILTER', tickSize: '0.01'}] },
      { symbol: 'SOLUSDT', status: 'TRADING', quoteAsset: 'USDT', filters: [{filterType: 'PRICE_FILTER', tickSize: '0.01'}] },
      { symbol: 'XRPUSDT', status: 'TRADING', quoteAsset: 'USDT', filters: [{filterType: 'PRICE_FILTER', tickSize: '0.0001'}] },
      { symbol: 'PIXELUSDT', status: 'TRADING', quoteAsset: 'USDT', filters: [{filterType: 'PRICE_FILTER', tickSize: '0.00001'}] },
      { symbol: 'PORTALUSDT', status: 'TRADING', quoteAsset: 'USDT', filters: [{filterType: 'PRICE_FILTER', tickSize: '0.0001'}] },
      { symbol: 'ACEUSDT', status: 'TRADING', quoteAsset: 'USDT', filters: [{filterType: 'PRICE_FILTER', tickSize: '0.001'}] },
      // Додайте більше символів
    ]
  },
  balance: { USDT: { available: '10000' } },
  klines: (symbol, interval, startTime, endTime, limit) => {
    logger.warn(`Mock Klines called for ${symbol}, interval ${interval}. This is a simulation.`);
    // Повертаємо пустий масив або заглушку для mock-режиму,
    // бо завантаження реальних Klines не має відбуватися в симуляції через binanceClient
    // АБО: якщо ви хочете тестувати download-historical у симуляції,
    // то тут має бути логіка, яка генерує "мокових" Klines.
    // Наразі для download-historical ми очікуємо реальне підключення до Binance.
    return []; 
  }
};

let exchangeInfoCache = null;
let cacheTimestamp = 0;

/**
 * Отримує інформацію про всі доступні торгові пари
 * @returns {Promise<Array>} Масив об'єктів з інформацією про торгові пари
 */
export const getExchangeInfo = async () => {
  const client = await initializeBinanceClient();
  const response = await client.exchangeInfo();
  return response.data.symbols;
};

export const getBalance = async (asset = 'USDT') => {
  if (isSimulation()) {
    return parseFloat(mockData.balance[asset]?.available || 0);
  }

  const client = await initializeBinanceClient();
  const response = await client.account();
  const balances = response.data.balances;
  const assetBalance = balances.find(b => b.asset === asset);
  return parseFloat(assetBalance?.free || 0);
};

/**
 * Отримує історичні дані (свічки) для вказаної торгової пари
 * @param {string} symbol - Торгова пара (наприклад, 'BTCUSDT')
 * @param {string} interval - Інтервал свічок (наприклад, '1m', '5m', '1h')
 * @param {number} startTime - Початковий час в мілісекундах
 * @param {number} endTime - Кінцевий час в мілісекундах
 * @param {number} limit - Максимальна кількість свічок (макс. 1000)
 * @returns {Promise<Array>} Масив свічок
 */
export const getKlines = async (symbol, interval, startTime, endTime, limit = 1000) => {
  const client = await initializeBinanceClient();
  const response = await client.klines(symbol, interval, {
    startTime,
    endTime,
    limit
  });
  return response.data;
};

// Binance API helper methods

/**
 * Перевіряє ліквідність символу через 24h ticker
 * @param {string} symbol - Торгова пара
 * @returns {Promise<number>} Об'єм торгівлі в USDT за 24h
 */
export const checkLiquidity = async (symbol) => {
  if (isSimulation()) {
    return 1000000; // Mock liquidity для симуляції
  }

  const client = await initializeBinanceClient();
  const response = await client.ticker24hr(symbol);
  const ticker = response.data;
  return parseFloat(ticker.quoteVolume || 0);
};

/**
 * Отримує поточну ціну символу
 * @param {string} symbol - Торгова пара
 * @returns {Promise<number>} Поточна ціна
 */
export const getPrice = async (symbol) => {
  if (isSimulation()) {
    return 100; // Mock ціна для симуляції
  }

  const client = await initializeBinanceClient();
  const response = await client.tickerPrice(symbol);
  return parseFloat(response.data.price);
};

/**
 * Розміщує ринковий ордер на купівлю
 * @param {string} symbol - Торгова пара
 * @param {number} quoteOrderQty - Сума в USDT для купівлі
 * @returns {Promise<Object>} Результат ордера
 */
export const marketBuy = async (symbol, quoteOrderQty) => {
  if (isSimulation()) {
    logger.info(`[SIMULATION] Market buy ${symbol} for ${quoteOrderQty} USDT`);
    return {
      data: {
        orderId: Math.floor(Math.random() * 1000000),
        symbol,
        status: 'FILLED',
        executedQty: (quoteOrderQty / 100).toFixed(6),
        cummulativeQuoteQty: quoteOrderQty,
        fills: [{
          price: '100',
          qty: (quoteOrderQty / 100).toFixed(6),
          commission: (quoteOrderQty * 0.001).toFixed(6),
          commissionAsset: 'USDT'
        }]
      }
    };
  }

  const client = await initializeBinanceClient();
  return await client.newOrder(symbol, 'BUY', 'MARKET', {
    quoteOrderQty: quoteOrderQty.toFixed(2)
  });
};

/**
 * Розміщує лімітний ордер на продаж
 * @param {string} symbol - Торгова пара
 * @param {number} quantity - Кількість для продажу
 * @param {number} price - Ціна продажу
 * @returns {Promise<Object>} Результат ордера
 */
export const placeLimitSell = async (symbol, quantity, price) => {
  if (isSimulation()) {
    logger.info(`[SIMULATION] Limit sell ${quantity} ${symbol} at ${price}`);
    return {
      data: {
        orderId: Math.floor(Math.random() * 1000000),
        symbol,
        status: 'NEW',
        side: 'SELL',
        type: 'LIMIT',
        price: price.toString(),
        origQty: quantity.toString()
      }
    };
  }

  const client = await initializeBinanceClient();
  return await client.newOrder(symbol, 'SELL', 'LIMIT', {
    quantity: quantity.toString(),
    price: price.toString(),
    timeInForce: 'GTC'
  });
};

/**
 * Розміщує стоп-лосс ордер
 * @param {string} symbol - Торгова пара
 * @param {number} quantity - Кількість
 * @param {number} stopPrice - Ціна активації стоп-лосса
 * @param {number} limitPrice - Лімітна ціна після активації
 * @returns {Promise<Object>} Результат ордера
 */
export const placeStopLoss = async (symbol, quantity, stopPrice, limitPrice) => {
  if (isSimulation()) {
    logger.info(`[SIMULATION] Stop-loss ${quantity} ${symbol} at stop ${stopPrice}, limit ${limitPrice}`);
    return {
      data: {
        orderId: Math.floor(Math.random() * 1000000),
        symbol,
        status: 'NEW',
        side: 'SELL',
        type: 'STOP_LOSS_LIMIT',
        stopPrice: stopPrice.toString(),
        price: limitPrice.toString(),
        origQty: quantity.toString()
      }
    };
  }

  const client = await initializeBinanceClient();
  return await client.newOrder(symbol, 'SELL', 'STOP_LOSS_LIMIT', {
    quantity: quantity.toString(),
    price: limitPrice.toString(),
    stopPrice: stopPrice.toString(),
    timeInForce: 'GTC'
  });
};

/**
 * Отримує статус ордера
 * @param {string} symbol - Торгова пара
 * @param {string|number} orderId - ID ордера
 * @returns {Promise<Object>} Статус ордера
 */
export const getOrderStatus = async (symbol, orderId) => {
  if (isSimulation()) {
    // В симуляції випадково повертаємо статуси
    const statuses = ['NEW', 'FILLED', 'PARTIALLY_FILLED'];
    return {
      data: {
        orderId,
        symbol,
        status: statuses[Math.floor(Math.random() * statuses.length)]
      }
    };
  }

  const client = await initializeBinanceClient();
  return await client.getOrder(symbol, { orderId });
};

/**
 * Скасовує ордер
 * @param {string} symbol - Торгова пара
 * @param {string|number} orderId - ID ордера
 * @returns {Promise<Object>} Результат скасування
 */
export const cancelOrder = async (symbol, orderId) => {
  if (isSimulation()) {
    logger.info(`[SIMULATION] Cancel order ${orderId} for ${symbol}`);
    return {
      data: {
        orderId,
        symbol,
        status: 'CANCELED'
      }
    };
  }

  const client = await initializeBinanceClient();
  return await client.cancelOrder(symbol, { orderId });
};

export default {
  initializeBinanceClient,
  getExchangeInfo,
  getBalance,
  getKlines,
  checkLiquidity,
  getPrice,
  marketBuy,
  placeLimitSell,
  placeStopLoss,
  getOrderStatus,
  cancelOrder};
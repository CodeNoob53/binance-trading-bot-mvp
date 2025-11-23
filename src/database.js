import sqlite3 from 'sqlite3';
import { promisify } from 'util';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import logger from './logger.js';
import { currentMode } from './modes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Створюємо директорію для бази даних, якщо вона не існує
const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
  logger.info('Created data directory');
}

const dbPath = path.join(dataDir, `bot_${currentMode()}.db`);
logger.info(`Using database: ${dbPath}`);

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    logger.error('Error opening database:', err);
    process.exit(1);
  }
  logger.info('Connected to the SQLite database.');
});

// Promisify методи для async/await
const runAsync = promisify(db.run).bind(db);
const getAsync = promisify(db.get).bind(db);
const allAsync = promisify(db.all).bind(db);

// Розширена схема для ML та аналітики
const initSchema = async () => {
  try {
    await runAsync(`
      CREATE TABLE IF NOT EXISTS trades (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        symbol TEXT NOT NULL,
        mode TEXT NOT NULL,
        buyPrice REAL NOT NULL,
        buyQuantity REAL NOT NULL,
        buyOrderId TEXT NOT NULL,
        tpOrderId TEXT,
        slOrderId TEXT,
        status TEXT NOT NULL DEFAULT 'ACTIVE',
        entryTime INTEGER NOT NULL,
        exitTime INTEGER,
        sellPrice REAL,
        profitLoss REAL,
        maxPrice REAL,
        minPrice REAL,
        holdTime INTEGER,
        volume24h REAL,
        priceChange24h REAL,
        entryHourOfDay INTEGER,
        entryDayOfWeek INTEGER,
        entryMonth INTEGER,
        isNewListing BOOLEAN DEFAULT FALSE,
        initialPrice REAL,
        maxPriceAfterListing REAL,
        minPriceAfterListing REAL,
        category TEXT,
        buyCommission REAL,
        sellCommission REAL
      );
    `);

    await runAsync(`
      CREATE TABLE IF NOT EXISTS listing_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        symbol TEXT NOT NULL UNIQUE,
        listingTime INTEGER NOT NULL,
        initialPrice REAL,
        price1h REAL,
        price24h REAL,
        price48h REAL,
        maxPrice48h REAL,
        minPrice48h REAL,
        volume48h REAL,
        category TEXT
      );
    `);

    await runAsync(`
      CREATE TABLE IF NOT EXISTS simulation_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        runId TEXT NOT NULL UNIQUE,
        timestamp INTEGER NOT NULL,
        parameters TEXT,
        totalTrades INTEGER,
        winningTrades INTEGER,
        losingTrades INTEGER,
        totalProfit REAL,
        maxDrawdown REAL,
        sharpeRatio REAL,
        winRate REAL,
        avgProfit REAL,
        avgLoss REAL,
        bestTrade TEXT,
        worstTrade TEXT
      );
    `);
    
    // Нова таблиця для збереження Klines
    await runAsync(`
      CREATE TABLE IF NOT EXISTS klines (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        symbol TEXT NOT NULL,
        interval TEXT NOT NULL,
        openTime INTEGER NOT NULL,
        open REAL NOT NULL,
        high REAL NOT NULL,
        low REAL NOT NULL,
        close REAL NOT NULL,
        volume REAL NOT NULL,
        closeTime INTEGER NOT NULL,
        quoteAssetVolume REAL NOT NULL,
        numberOfTrades INTEGER NOT NULL,
        takerBuyBaseAssetVolume REAL NOT NULL,
        takerBuyQuoteAssetVolume REAL NOT NULL,
        UNIQUE(symbol, interval, openTime)
      );
    `);

    logger.info('Database schema initialized successfully');
  } catch (error) {
    logger.error('Error initializing database schema:', error);
    throw error;
  }
};

// Функції для роботи з Klines
export const saveKline = async (klineData) => {
  const { symbol, interval, openTime, open, high, low, close, volume, closeTime, quoteAssetVolume, numberOfTrades, takerBuyBaseAssetVolume, takerBuyQuoteAssetVolume } = klineData;
  const sql = `
    INSERT OR IGNORE INTO klines (symbol, interval, openTime, open, high, low, close, volume, closeTime, quoteAssetVolume, numberOfTrades, takerBuyBaseAssetVolume, takerBuyQuoteAssetVolume)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  await runAsync(sql, [symbol, interval, openTime, open, high, low, close, volume, closeTime, quoteAssetVolume, numberOfTrades, takerBuyBaseAssetVolume, takerBuyQuoteAssetVolume]);
};

export const getKlines = async (symbol, interval, startTime, endTime) => {
  return await allAsync(
    'SELECT * FROM klines WHERE symbol = ? AND interval = ? AND openTime BETWEEN ? AND ? ORDER BY openTime ASC',
    [symbol, interval, startTime, endTime]
  );
};

// Функції для роботи з відомими символами
export const getKnownSymbols = async () => {
  const result = await getAsync('SELECT GROUP_CONCAT(symbol) as symbols FROM (SELECT DISTINCT symbol FROM listing_history)');
  if (!result || !result.symbols) {
    return [];
  }
  return result.symbols.split(',');
};

export const saveKnownSymbols = async (symbols) => {
  // Зберігаємо нові символи в listing_history з базовими даними
  for (const symbol of symbols) {
    const exists = await getAsync('SELECT symbol FROM listing_history WHERE symbol = ?', [symbol]);
    if (!exists) {
      await runAsync(
        'INSERT INTO listing_history (symbol, listingTime) VALUES (?, ?)',
        [symbol, Date.now()]
      );
    }
  }
};

// Функції для роботи з трейдами
export const saveTrade = async (tradeData) => {
  const {
    symbol,
    mode,
    buyPrice,
    buyQuantity,
    buyOrderId,
    tpOrderId,
    slOrderId,
    entryTime,
    volume24h,
    priceChange24h,
    isNewListing,
    initialPrice,
    category,
    buyCommission
  } = tradeData;

  const now = new Date();
  const entryHourOfDay = now.getHours();
  const entryDayOfWeek = now.getDay();
  const entryMonth = now.getMonth();

  const sql = `
    INSERT INTO trades (
      symbol, mode, buyPrice, buyQuantity, buyOrderId, tpOrderId, slOrderId,
      status, entryTime, volume24h, priceChange24h, entryHourOfDay,
      entryDayOfWeek, entryMonth, isNewListing, initialPrice, category, buyCommission
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const result = await runAsync(sql, [
    symbol, mode, buyPrice, buyQuantity, buyOrderId, tpOrderId, slOrderId,
    entryTime, volume24h, priceChange24h, entryHourOfDay, entryDayOfWeek,
    entryMonth, isNewListing, initialPrice, category, buyCommission
  ]);

  return result;
};

export const getActiveTrades = async () => {
  return await allAsync('SELECT * FROM trades WHERE status = ?', ['ACTIVE']);
};

export const updateTrade = async (id, updateData) => {
  const fields = [];
  const values = [];

  for (const [key, value] of Object.entries(updateData)) {
    fields.push(`${key} = ?`);
    values.push(value);
  }

  values.push(id);

  const sql = `UPDATE trades SET ${fields.join(', ')} WHERE id = ?`;
  return await runAsync(sql, values);
};

// Функції для роботи з історією лістингів
export const getListingHistory = async (startTime, endTime) => {
  if (startTime && endTime) {
    return await allAsync(
      'SELECT * FROM listing_history WHERE listingTime BETWEEN ? AND ? ORDER BY listingTime ASC',
      [startTime, endTime]
    );
  }
  return await allAsync('SELECT * FROM listing_history ORDER BY listingTime ASC');
};

export const saveListingHistory = async (listingData) => {
  const {
    symbol,
    listingTime,
    initialPrice,
    price1h,
    price24h,
    price48h,
    maxPrice48h,
    minPrice48h,
    volume48h,
    category
  } = listingData;

  const sql = `
    INSERT OR REPLACE INTO listing_history (
      symbol, listingTime, initialPrice, price1h, price24h, price48h,
      maxPrice48h, minPrice48h, volume48h, category
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  return await runAsync(sql, [
    symbol, listingTime, initialPrice, price1h, price24h, price48h,
    maxPrice48h, minPrice48h, volume48h, category
  ]);
};

// Функції для роботи з результатами симуляції
export const saveSimulationResult = async (resultData) => {
  const {
    runId,
    timestamp,
    parameters,
    totalTrades,
    winningTrades,
    losingTrades,
    totalProfit,
    maxDrawdown,
    sharpeRatio,
    winRate,
    avgProfit,
    avgLoss,
    bestTrade,
    worstTrade
  } = resultData;

  const sql = `
    INSERT OR REPLACE INTO simulation_results (
      runId, timestamp, parameters, totalTrades, winningTrades, losingTrades,
      totalProfit, maxDrawdown, sharpeRatio, winRate, avgProfit, avgLoss,
      bestTrade, worstTrade
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  return await runAsync(sql, [
    runId, timestamp, JSON.stringify(parameters), totalTrades, winningTrades,
    losingTrades, totalProfit, maxDrawdown, sharpeRatio, winRate, avgProfit,
    avgLoss, JSON.stringify(bestTrade), JSON.stringify(worstTrade)
  ]);
};

// Ініціалізація схеми при запуску
initSchema().catch(err => {
  logger.error('Failed to initialize database schema:', err);
  process.exit(1);
});

// Експортуємо всі необхідні методи
export {
  runAsync as run,
  getAsync as get,
  allAsync as all,
  initSchema
};

export default db;
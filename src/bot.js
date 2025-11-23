import { config } from './config.js';
import { isSimulation } from './modes.js';
import { scanForNewListings, monitorActiveTrades } from './tradingBot.js';
import { HistoricalSimulator } from './simulation/historicalSimulator.js';
import logger from './logger.js';
import { sleep } from './utils.js';

let isRunning = true;
let scanInterval = null;
let monitorInterval = null;

/**
 * Запускає бота в режимі симуляції
 */
async function runSimulationMode() {
  logger.info('🎮 Starting bot in SIMULATION mode...');

  try {
    const simulator = new HistoricalSimulator({
      startDate: config.SIMULATION_START_DATE,
      endDate: config.SIMULATION_END_DATE,
      initialBalance: config.SIMULATION_INITIAL_BALANCE,
      buyAmount: config.BUY_AMOUNT_USDT,
      takeProfitPercent: config.TAKE_PROFIT_PERCENT,
      stopLossPercent: config.STOP_LOSS_PERCENT,
      maxOpenTrades: config.MAX_OPEN_TRADES,
      minLiquidityUSDT: config.MIN_LIQUIDITY_USDT
    });

    const results = await simulator.runSimulation();

    logger.info('📊 Simulation completed!');
    logger.info('═══════════════════════════════════════');
    logger.info(`Total Trades: ${results.totalTrades}`);
    logger.info(`Winning Trades: ${results.winningTrades}`);
    logger.info(`Losing Trades: ${results.losingTrades}`);
    logger.info(`Win Rate: ${results.winRate.toFixed(2)}%`);
    logger.info(`Total Profit: ${results.totalProfit.toFixed(2)}%`);
    logger.info(`Final Balance: ${results.finalBalance.toFixed(2)} USDT`);
    logger.info(`Max Drawdown: ${results.maxDrawdown.toFixed(2)}%`);
    logger.info(`Sharpe Ratio: ${results.sharpeRatio.toFixed(2)}`);
    logger.info('═══════════════════════════════════════');
    logger.info('✅ Simulation results saved to database');

  } catch (error) {
    logger.error('❌ Simulation failed:', error);
    throw error;
  }
}

/**
 * Запускає бота в режимі live trading (production або testnet)
 */
async function runLiveMode() {
  logger.info('🚀 Starting bot in LIVE mode...');
  logger.info(`Scan interval: ${config.SCAN_INTERVAL_MS / 1000} seconds`);
  logger.info(`Buy amount: ${config.BUY_AMOUNT_USDT} USDT`);
  logger.info(`Take profit: ${(config.TAKE_PROFIT_PERCENT * 100).toFixed(2)}%`);
  logger.info(`Stop loss: ${(config.STOP_LOSS_PERCENT * 100).toFixed(2)}%`);
  logger.info(`Max open trades: ${config.MAX_OPEN_TRADES}`);
  logger.info('═══════════════════════════════════════');

  // Перший скан при запуску
  logger.info('Running initial scan...');
  await scanForNewListings().catch(error => {
    logger.error('Initial scan error:', error);
  });

  // Запускаємо моніторинг активних угод кожні 10 секунд
  const monitoringLoop = async () => {
    while (isRunning) {
      try {
        await monitorActiveTrades();
      } catch (error) {
        logger.error('Monitoring error:', error);
      }
      await sleep(10000); // 10 секунд
    }
  };

  // Запускаємо сканування нових лістингів за інтервалом
  const scanningLoop = async () => {
    while (isRunning) {
      try {
        await scanForNewListings();
      } catch (error) {
        logger.error('Scanning error:', error);
      }
      await sleep(config.SCAN_INTERVAL_MS);
    }
  };

  // Запускаємо обидва цикли паралельно
  logger.info('✅ Bot is running. Press Ctrl+C to stop.');
  await Promise.all([
    monitoringLoop(),
    scanningLoop()
  ]);
}

/**
 * Головна функція для запуску бота
 */
export async function startBot() {
  try {
    if (isSimulation()) {
      // Режим симуляції - запускаємо бектестинг
      await runSimulationMode();
    } else {
      // Режим live trading - запускаємо основні цикли
      await runLiveMode();
    }
  } catch (error) {
    logger.error('Fatal error in bot:', error);
    throw error;
  }
}

/**
 * Зупиняє бота
 */
export function stopBot() {
  logger.info('🛑 Stopping bot...');
  isRunning = false;

  if (scanInterval) {
    clearInterval(scanInterval);
    scanInterval = null;
  }

  if (monitorInterval) {
    clearInterval(monitorInterval);
    monitorInterval = null;
  }

  logger.info('✅ Bot stopped');
}

// Обробка сигналів зупинки
process.on('SIGINT', () => {
  stopBot();
  process.exit(0);
});

process.on('SIGTERM', () => {
  stopBot();
  process.exit(0);
});

export default {
  startBot,
  stopBot
};

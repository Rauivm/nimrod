import { parentPort, workerData } from 'node:worker_threads';
import { simulate } from './engineDispatcher.js';
parentPort.postMessage(simulate(workerData));

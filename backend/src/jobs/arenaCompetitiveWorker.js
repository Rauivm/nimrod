import {prepareOnePower,driveCompetitiveQueue} from '../services/arena/competitive/service.js';
export function startCompetitiveWorker(log=console){
  let stopped=false,timer,inFlight;
  const tick=async()=>{
    inFlight=(async()=>{try{await driveCompetitiveQueue();await prepareOnePower();await driveCompetitiveQueue();}catch(error){log.error(error,'Competitive queue remains pending for retry.');}})();
    await inFlight;if(!stopped)timer=setTimeout(tick,2000);
  };
  void tick();return async()=>{stopped=true;clearTimeout(timer);await inFlight;};
}

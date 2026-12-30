import { useCallback } from 'react';

// All entry points open the same confirmation step, including the HTML5 portal.
export function useFoundryLaunch() {
  const launch = useCallback(({sessionId, missionId} = {}) => {
    window.dispatchEvent(new window.CustomEvent('nimrod:choose-table', {detail:{sessionId,missionId}}));
  }, []);
  return {launch,loading:false,error:null};
}

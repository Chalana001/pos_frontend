import { useEffect, useState } from 'react';
import { getModuleState, subscribeToModules } from '../utils/moduleAccess';

const useCorrectionModule = (moduleKey) => {
  const [modules, setModules] = useState(getModuleState);

  useEffect(() => subscribeToModules(setModules), []);

  return modules.loaded === true ? modules.enabled.has(moduleKey) : null;
};

export default useCorrectionModule;

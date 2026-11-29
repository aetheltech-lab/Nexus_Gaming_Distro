import React from 'react';
import ArgusCommand from './ArgusCommand';
import { useNexusOptional } from '../context/NexusContext';

const ArgusModule = ({ onClose, isHidden = false, embedded = true }) => {
  const nexus = useNexusOptional();
  return (
    <ArgusCommand
      onClose={onClose}
      isHidden={isHidden}
      nexus={nexus}
      embedded={embedded}
    />
  );
};

export default ArgusModule;

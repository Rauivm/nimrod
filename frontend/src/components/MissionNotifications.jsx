import { Bell } from 'lucide-react';
import { useNotifications } from '../contexts/NotificationContext.jsx';
import { Badge, Button } from './ui.jsx';

export default function MissionNotifications() {
  const { missions, open } = useNotifications();
  return <Button variant="ghost" onClick={() => open('missions')}>
    <Bell size={16} aria-hidden="true" /> Notificações do quadro
    <Badge>{missions.unread} {missions.unread === 1 ? 'não lida' : 'não lidas'}</Badge>
  </Button>;
}

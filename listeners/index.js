import * as actions from './actions/index.js';
import * as commands from './commands/index.js';
import * as events from './events/index.js';
import * as messages from './messages/index.js';
import * as shortcuts from './shortcuts/index.js';
import * as views from './views/index.js';
import * as overtime from '../features/overtime/index.js';
import * as partTime from '../features/part-time/index.js';
import * as shared from '../features/shared/index.js';

// 기능별 핸들러는 features/<기능>/index.js에서 등록
export const registerListeners = (app) => {
  overtime.register(app);
  partTime.register(app);
  shared.register(app);
  actions.register(app);
  commands.register(app);
  events.register(app);
  messages.register(app);
  shortcuts.register(app);
  views.register(app);
};

import type { AppTab } from './tabs.types';

export type AppBackAction = 'close-activity' | 'home' | 'exit';

export function getAppBackAction(activeTab: AppTab, hasSelectedActivity: boolean): AppBackAction {
  if (hasSelectedActivity) return 'close-activity';
  if (activeTab !== 'Home') return 'home';
  return 'exit';
}

import type { AdminViewServerProps } from 'payload'
import { requireWorkspaceRole, WorkspacePage, WorkspaceShell } from './WorkspaceShell'
import { ConnectedBrowserList } from './ConnectedBrowserList'
export function ConnectedBrowsersView(props: AdminViewServerProps) {
  requireWorkspaceRole(props, 'admin')
  return <WorkspaceShell props={props}><WorkspacePage title="Connected browsers" description="Manage N360 Clipper and legacy browser connections. Each expires after 12 hours; disconnect a browser at any time.">
    <ConnectedBrowserList />
  </WorkspacePage></WorkspaceShell>
}

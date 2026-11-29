import './theme.css'
import 'household-ui/ui/tokens.css'
import 'household-ui/ui/base.css'
import { render } from 'preact'
import { registerSW } from 'virtual:pwa-register'
import { startUpdateWatch } from 'household-ui/ui/updates.ts'
import { Root } from './root.tsx'

startUpdateWatch(registerSW)

render(<Root />, document.getElementById('app')!)

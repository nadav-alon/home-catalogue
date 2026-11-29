import './theme.css'
import 'household-ui/ui/tokens.css'
import 'household-ui/ui/base.css'
import { render } from 'preact'
import { registerUpdates } from './registerUpdates.ts'
import { Root } from './root.tsx'

registerUpdates()

render(<Root />, document.getElementById('app')!)

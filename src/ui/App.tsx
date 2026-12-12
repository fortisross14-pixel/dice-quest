import { useStore } from '../store/store'
import { CreationScreen } from './CreationScreen'
import { GameScreen } from './GameScreen'
import { TitleScreen } from './TitleScreen'

export function App() {
  const screen = useStore((state) => state.screen)
  if (screen === 'create') return <CreationScreen />
  if (screen === 'game') return <GameScreen />
  return <TitleScreen />
}

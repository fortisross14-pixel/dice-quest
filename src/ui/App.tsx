import { useEffect } from 'react'
import { useStore } from '../store/store'
import { CreationScreen } from './CreationScreen'
import { GameScreen } from './GameScreen'
import { KeyScreen } from './KeyScreen'
import { TitleScreen } from './TitleScreen'

export function App() {
  const screen = useStore((state) => state.screen)
  const refreshSaves = useStore((state) => state.refreshSaves)
  useEffect(() => {
    void refreshSaves()
  }, [refreshSaves])

  if (screen === 'key') return <KeyScreen />
  if (screen === 'create') return <CreationScreen />
  if (screen === 'game') return <GameScreen />
  return <TitleScreen />
}

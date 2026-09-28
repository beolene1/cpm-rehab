import { useState } from 'react'
import { Sidebar, type PageKey } from './components/Sidebar'
import { DevStats } from './components/DevStats'
import { DashboardPage } from './pages/DashboardPage'
import { HistoryPage } from './pages/HistoryPage'
import { CalibrationPage } from './pages/CalibrationPage'
import { SettingsPage } from './pages/SettingsPage'
import { useSettings } from './hooks/useSettings'
import { useLiveData } from './hooks/useLiveData'

// ?page=history 처럼 URL로 바로 열 수 있음 (스크린샷·발표 리허설용)
const params = new URLSearchParams(location.search)
const initialPage = (params.get('page') as PageKey) || 'dashboard'
const showDebug = params.has('debug')

export default function App() {
  const [page, setPage] = useState<PageKey>(initialPage)
  const { settings, update, reset } = useSettings()
  // 실시간 데이터는 App에서 한 번만 받고 화면들에 나눠줌 (연결은 하나)
  const [live, actions, stats, session] = useLiveData(settings)

  return (
    <div className="app">
      <Sidebar page={page} onChange={setPage} />
      <main className="main">
        {page === 'dashboard' && <DashboardPage live={live} actions={actions} settings={settings} />}
        {page === 'history' && <HistoryPage settings={settings} connection={live.connection} onConnect={actions.connect} current={session} />}
        {page === 'calibration' && <CalibrationPage live={live} actions={actions} />}
        {page === 'settings' && (
          <SettingsPage settings={settings} update={update} reset={reset} connection={live.connection} onConnect={actions.connect} />
        )}
      </main>
      {/* 개발 패널: 기본은 숨김. 주소 뒤에 ?debug 를 붙이면 표시 (예: localhost:5173/?debug) */}
      {showDebug && <DevStats stats={stats} rounds={session?.rounds ?? []} />}
    </div>
  )
}

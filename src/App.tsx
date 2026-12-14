import { useHashPath, go } from './state/router';
import { useState } from 'react';
import { legacyNotice, store } from './state/store';
import { ToastHost, toast } from './components/ui';
import { CaseList } from './pages/CaseList';
import { CaseWorkspace } from './pages/CaseWorkspace';
import { ReportPage } from './pages/ReportPage';
import { TechPage } from './pages/TechPage';

export default function App() {
  const parts = useHashPath();
  const [root, id, tab] = parts;
  const [showLegacy, setShowLegacy] = useState(legacyNotice.show);

  // 顧客閱讀用報告：不顯示工作台框架
  if (root === 'report' && id) return <ReportPage id={id} />;

  return (
    <div className="app">
      <header className="topbar no-print">
        <button className="brand" onClick={() => go('')}>
          <span className="brand-mark" aria-hidden>揪</span>
          <span>
            <strong>揪居家</strong>
            <small>生活顧問工作台</small>
          </span>
        </button>
        <span className="proto-tag">競賽展示原型・資料僅存於本機瀏覽器</span>
        <nav className="topnav">
          <button className={!root ? 'on' : ''} onClick={() => go('')}>
            案件列表
          </button>
          <button
            className="ghost"
            onClick={() => {
              if (confirm('確定要清除本機資料並還原為示範案件嗎？目前的案件資料將被示範資料取代，且無法復原。')) {
                store.resetDemo();
                go('');
                toast('已還原示範資料');
              }
            }}
          >
            還原示範資料
          </button>
        </nav>
      </header>
      {showLegacy && (
        <div className="legacy-notice no-print" role="alert" data-testid="legacy-notice">
          <span>
            偵測到舊版（v1.0）本機資料。資料格式已更新且不相容，目前改為顯示示範資料；本原型不提供資料轉移，舊版案件不會出現在此版本中。
          </span>
          <button
            className="btn sm"
            onClick={() => {
              legacyNotice.dismiss();
              setShowLegacy(false);
            }}
            data-testid="legacy-dismiss"
          >
            我知道了
          </button>
        </div>
      )}
      <main className="main">
        {root === 'case' && id ? (
          <CaseWorkspace id={id} tab={tab ?? 'needs'} />
        ) : root === 'tech' && id ? (
          <TechPage id={id} />
        ) : (
          <CaseList />
        )}
      </main>
      <ToastHost />
    </div>
  );
}

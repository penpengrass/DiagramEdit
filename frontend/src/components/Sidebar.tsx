import React from 'react';
import '../styles/Sidebar.css'
import { ComponentKey } from '../App'
interface Props {
  selected: ComponentKey;
  onSelect: (key: ComponentKey) => void;
}
/*const SideBar2: React.FC<Props> = ({ selected, onSelect }) => {
  const keys: ComponentKey[] = ['A'];
  return (
    <div>
      {keys.map((key) => (
        <button key={key} onClick={() => onSelect(key)} style={{
          fontWeight: selected === key ? 'bold' : 'normal',
        }}
        >
          Show {key}
        </button>
      ))}

    </div>
  )
}*/
const SideBar: React.FC<Props> = ({ onSelect }) => {
  /*const [currentComponent, setCurrentComponent] = useState<'A' | 'B'>('A');
  const [csvData, setCsvData] = useState<any>([]);
  const [DiaData, setOudData] =useState<any>([]);*/
  //{currentComponent === 'B' && <StationShow stationsA={StationList}/>}
  return (
    <>
      <aside id="SideBar">
        <p>サイドメニュー</p>
        <button onClick={() => onSelect('A')}>ファイル内容</button>
        <button onClick={() => onSelect('B')}>駅一覧</button>
        <button onClick={() => onSelect('C')}>列車種別</button>
        <button onClick={() => onSelect('D')}>下り列車</button>
        <button onClick={() => onSelect('E')}>上り列車</button>
        <button onClick={() => onSelect('F')}>表サンプル</button>
        <button onClick={() => onSelect('H')}>ダイヤグラム</button>
        <button onClick={() => onSelect('N')}>走行位置</button>
        <button onClick={() => onSelect('O')}>ファイル編集</button>
        <button onClick={() => onSelect('G')}>駅時刻表</button>
        <button onClick={() => onSelect('I')}>データベース化</button>
        <button onClick={() => onSelect('J')}>駅データベース</button>
        <button onClick={() => onSelect('K')}>種別データベース</button>
        <button onClick={() => onSelect('L')}>列車データベース</button>
        <button onClick={() => onSelect('M')}>DB駅時刻表</button>
      </aside>
    </>
  )
}
export default SideBar
import React, { useState, useEffect } from 'react';
import { Calendar, Users, Trophy, ChevronRight, CheckCircle, Info, Lock, Edit, Plus, Trash2, X, LogOut } from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { 
  getFirestore, collection, getDocs, doc, runTransaction, query, orderBy, addDoc, updateDoc, deleteDoc 
} from 'firebase/firestore';
import { 
  getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut 
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: "AIzaSyC6wV18t1VLhAkfNi5Lg7Hj24qBVqZqSlc",
  authDomain: "minnano-cup.firebaseapp.com",
  projectId: "minnano-cup",
  storageBucket: "minnano-cup.firebasestorage.app",
  messagingSenderId: "90371582785",
  appId: "1:90371582785:web:79bf9d38647d97063f8fc0"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

type EventDate = {
  id: string;
  dateStr: string;
  timestamp: number;
  location: string;
  maxGroups: number;
  maxParticipants: number;
  currentParticipants: number;
  remainingSlots: number;
  priceStr: string;
  status: '受付中' | '残りわずか' | '満員' | '受付終了';
};

const fallbackEvents: EventDate[] = [
  { id: '1', dateStr: '2026年9月14日（月）', timestamp: 1784041200000, location: 'デイリー信楽カントリー倶楽部', maxGroups: 5, maxParticipants: 20, currentParticipants: 15, remainingSlots: 5, priceStr: '12,000円（プレー代込）', status: '受付中' },
];

export default function App() {
  const [events, setEvents] = useState<EventDate[]>(fallbackEvents);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [formData, setFormData] = useState({
    name: '', kana: '', phone: '', email: '', participantsCount: 1, companions: '', avgScore: '', notes: '', agreed: false
  });

  const [user, setUser] = useState<any>(null);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Partial<EventDate>>({});

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsubscribe();
  }, []);

  const fetchEvents = async () => {
    try {
      const q = query(collection(db, 'events'), orderBy('timestamp', 'asc'));
      const querySnapshot = await getDocs(q);
      if (!querySnapshot.empty) {
        const fetchedEvents: EventDate[] = [];
        querySnapshot.forEach((doc) => {
          fetchedEvents.push({ id: doc.id, ...doc.data() } as EventDate);
        });
        setEvents(fetchedEvents);
      } else {
        setEvents([]); 
      }
    } catch (error) {
      console.warn("Firestore読込エラー。サンプルを表示します。", error);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  const scrollToForm = (eventId?: string) => {
    if (eventId) setSelectedEventId(eventId);
    document.getElementById('application-form')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;
    const checked = (e.target as HTMLInputElement).checked;
    setFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!selectedEventId) return setErrorMsg('参加希望日を選択してください。');
    if (!formData.agreed) return setErrorMsg('個人情報の取扱いに同意してください。');

    setIsSubmitting(true);
    try {
      const eventRef = doc(db, 'events', selectedEventId);
      await runTransaction(db, async (transaction) => {
        const eventDoc = await transaction.get(eventRef);
        if (!eventDoc.exists()) throw new Error("イベントが存在しません。");

        const data = eventDoc.data() as EventDate;
        const newParticipantsCount = data.currentParticipants + Number(formData.participantsCount);
        const newRemaining = data.maxParticipants - newParticipantsCount;

        if (newRemaining < 0) throw new Error(`残り枠が足りません。（残り: ${data.remainingSlots}枠）`);

        let newStatus = '受付中';
        if (newRemaining === 0) newStatus = '満員';
        else if (newRemaining <= 3) newStatus = '残りわずか';

        transaction.update(eventRef, {
          currentParticipants: newParticipantsCount,
          remainingSlots: newRemaining,
          status: newStatus
        });

        const newApplicantRef = doc(collection(db, `events/${selectedEventId}/applicants`));
        transaction.set(newApplicantRef, { ...formData, createdAt: new Date().toISOString() });
      });

      setSubmitSuccess(true);
      fetchEvents(); 
    } catch (error: any) {
      setErrorMsg(error.message || 'エラーが発生しました。');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await signInWithEmailAndPassword(auth, loginEmail, loginPass);
      setShowLoginModal(false);
      setLoginEmail('');
      setLoginPass('');
    } catch (error) {
      alert('ログインに失敗しました。メールアドレスとパスワードを確認してください。');
    }
  };

  const handleAdminLogout = async () => {
    await signOut(auth);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const isNew = !editingEvent.id;
      const numMatch = editingEvent.dateStr?.match(/\d+/g);
      const tempTimestamp = numMatch && numMatch.length >= 3 
        ? parseInt(`${numMatch[0]}${numMatch[1].padStart(2, '0')}${numMatch[2].padStart(2, '0')}`) 
        : Date.now();

      const eventData = {
        dateStr: editingEvent.dateStr,
        timestamp: editingEvent.timestamp || tempTimestamp,
        location: editingEvent.location,
        maxGroups: Number(editingEvent.maxGroups),
        maxParticipants: Number(editingEvent.maxParticipants),
        priceStr: editingEvent.priceStr,
        currentParticipants: editingEvent.currentParticipants || 0,
        remainingSlots: Number(editingEvent.maxParticipants) - (editingEvent.currentParticipants || 0),
        status: (Number(editingEvent.maxParticipants) - (editingEvent.currentParticipants || 0)) === 0 ? '満員' : '受付中'
      };

      if (isNew) {
        await addDoc(collection(db, 'events'), eventData);
      } else {
        await updateDoc(doc(db, 'events', editingEvent.id as string), eventData);
      }
      
      setShowEditModal(false);
      fetchEvents();
    } catch (error) {
      alert('保存に失敗しました。');
      console.error(error);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    if (!window.confirm('本当にこの日程を削除しますか？')) return;
    try {
      await deleteDoc(doc(db, 'events', id));
      fetchEvents();
    } catch (error) {
      alert('削除に失敗しました。');
    }
  };

  return (
    <div className="font-sans text-gray-800 bg-gray-50 min-h-screen relative pb-16">
      
      {user && (
        <div className="bg-amber-500 text-white px-4 py-2 flex justify-between items-center sticky top-0 z-50 shadow-md">
          <div className="font-bold flex items-center gap-2">
            <Lock size={16} /> 管理者モードでログイン中
          </div>
          <button onClick={handleAdminLogout} className="bg-amber-600 hover:bg-amber-700 px-3 py-1 rounded text-sm flex items-center gap-1">
            <LogOut size={14} /> ログアウト
          </button>
        </div>
      )}

      <header className="relative bg-white">
        <div className="relative h-[60vh] min-h-[400px] w-full bg-slate-800">
          <img 
            src="https://images.unsplash.com/photo-1587174486073-ae5e5cff23aa?ixlib=rb-4.0.3&auto=format&fit=crop&w=1920&q=80"
            alt="美しいゴルフ場の風景" 
            className="w-full h-full object-cover opacity-60"
          />
          <div className="absolute inset-0 flex flex-col items-center justify-center text-white px-4 text-center">
            <h1 className="text-4xl md:text-5xl font-bold mb-4 tracking-wider drop-shadow-lg">みんなの月例杯</h1>
            <p className="text-lg md:text-xl mb-8 font-medium drop-shadow-md">
              ゴルフをもっと身近に、もっと楽しく。
            </p>
            <div className="flex flex-col sm:flex-row gap-4">
              <button 
                onClick={() => document.getElementById('schedule')?.scrollIntoView({ behavior: 'smooth' })}
                className="bg-white text-emerald-800 font-bold py-3 px-8 rounded-full shadow-lg hover:bg-gray-100 transition duration-300"
              >
                開催日程を見る
              </button>
              <button 
                onClick={() => scrollToForm()}
                className="bg-emerald-600 text-white font-bold py-3 px-8 rounded-full shadow-lg hover:bg-emerald-700 transition duration-300"
              >
                参加を申し込む
              </button>
            </div>
          </div>
        </div>
      </header>

      <section className="py-16 px-4 max-w-4xl mx-auto">
        <div className="text-center mb-12">
          <h2 className="text-3xl font-bold text-emerald-800 mb-6 relative inline-block">
            みんなの月例杯とは？
            <span className="absolute -bottom-2 left-1/2 transform -translate-x-1/2 w-16 h-1 bg-amber-400"></span>
          </h2>
          <p className="text-left md:text-center leading-relaxed text-gray-700 max-w-3xl mx-auto mb-8">
            みんなの月例杯は、ゴルフが好きな方ならどなたでも気軽に参加できるオープン月例杯です。<br className="hidden md:block"/>
            競技志向の方はもちろん、ゴルフ仲間を増やしたい方や、普段とは違うゴルフ場でプレーを楽しみたい方も大歓迎。<br className="hidden md:block"/>
            毎月開催し、年間を通じて誰もが楽しめるゴルフイベントを目指します。
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
            <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mb-4 text-emerald-600">
              <Users size={32} />
            </div>
            <h3 className="text-xl font-bold mb-2">どなたでも参加OK<br/>1名から申込可能</h3>
            <p className="text-sm text-gray-600">お一人でのご参加も大歓迎。組み合わせで新しいゴルフ仲間と出会えます。</p>
          </div>
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
            <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mb-4 text-emerald-600">
              <Trophy size={32} />
            </div>
            <h3 className="text-xl font-bold mb-2">豪華賞品あり<br/>ダブルペリア方式</h3>
            <p className="text-sm text-gray-600">
              順位はダブルペリアで決定。<br/>
              1位: 2万円分、2位: 1万円分、3位: 5千円分の金券！
              <span className="block text-xs text-amber-600 mt-1">※参加人数により変動あり。参加者全員に賞品をご用意！</span>
            </p>
          </div>
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col items-center text-center">
            <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mb-4 text-emerald-600">
              <Calendar size={32} />
            </div>
            <h3 className="text-xl font-bold mb-2">リーズナブルに<br/>毎月開催予定</h3>
            <p className="text-sm text-gray-600">参加費はプレー代込みでリーズナブル。複数のゴルフ場で毎月開催を予定しています。</p>
          </div>
        </div>
      </section>

      <section id="schedule" className="py-16 px-4 bg-emerald-50">
        <div className="max-w-4xl mx-auto">
          <div className="flex flex-col items-center mb-10">
            <h2 className="text-3xl font-bold text-emerald-800 relative inline-block mb-4">
              開催日程・お申込み
              <span className="absolute -bottom-2 left-1/2 transform -translate-x-1/2 w-16 h-1 bg-amber-400"></span>
            </h2>
            {user && (
              <button 
                onClick={() => {
                  setEditingEvent({ maxGroups: 10, maxParticipants: 40, priceStr: '15,000円（プレー代込）' });
                  setShowEditModal(true);
                }}
                className="mt-4 bg-blue-600 text-white px-4 py-2 rounded-full font-bold shadow flex items-center gap-2 hover:bg-blue-700"
              >
                <Plus size={18} /> 新規日程を追加する
              </button>
            )}
          </div>

          <div className="space-y-4">
            {events.length === 0 && <p className="text-center text-gray-500">現在、募集中の日程はありません。</p>}
            
            {events.map((event) => {
              const isFull = event.status === '満員' || event.remainingSlots <= 0;
              const isFew = !isFull && (event.status === '残りわずか' || event.remainingSlots <= 3);

              return (
                <div key={event.id} className="relative bg-white rounded-2xl shadow-sm border border-emerald-100 p-5 md:p-6 flex flex-col md:flex-row gap-4 items-center">
                  
                  {user && (
                    <div className="absolute top-2 right-2 flex gap-2">
                      <button onClick={() => { setEditingEvent(event); setShowEditModal(true); }} className="bg-gray-100 p-2 rounded text-blue-600 hover:bg-gray-200"><Edit size={16}/></button>
                      <button onClick={() => handleDeleteEvent(event.id)} className="bg-gray-100 p-2 rounded text-red-600 hover:bg-gray-200"><Trash2 size={16}/></button>
                    </div>
                  )}

                  <div className="flex-1 w-full">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-xl md:text-2xl font-bold text-gray-800">{event.dateStr}</h3>
                      {isFull && <span className="bg-red-500 text-white text-xs font-bold px-3 py-1 rounded-full">満員御礼</span>}
                      {isFew && <span className="bg-amber-500 text-white text-xs font-bold px-3 py-1 rounded-full animate-pulse">残りわずか！</span>}
                      {!isFull && !isFew && <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-3 py-1 rounded-full">受付中</span>}
                    </div>
                    <div className="text-gray-600 space-y-1 text-sm md:text-base">
                      <p><span className="font-semibold">会場：</span>{event.location}</p>
                      <p><span className="font-semibold">料金：</span><span className="text-emerald-700 font-bold">{event.priceStr}</span></p>
                      <p><span className="font-semibold">募集：</span>{event.maxGroups}組（定員{event.maxParticipants}名） / 現在の残り枠：<span className={isFew ? 'text-amber-600 font-bold' : ''}>{event.remainingSlots}枠</span></p>
                    </div>
                  </div>
                  
                  <div className="w-full md:w-auto mt-4 md:mt-0">
                    <button
                      onClick={() => scrollToForm(event.id)}
                      disabled={isFull}
                      className={`w-full md:w-auto px-6 py-3 rounded-xl font-bold shadow-sm transition flex items-center justify-center gap-2
                        ${isFull ? 'bg-gray-200 text-gray-500 cursor-not-allowed' : 'bg-emerald-600 text-white hover:bg-emerald-700 hover:shadow-md'}`}
                    >
                      {isFull ? '受付終了' : 'この日程に申し込む'}
                      {!isFull && <ChevronRight size={20} />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section id="application-form" className="py-16 px-4 max-w-3xl mx-auto">
        <div className="bg-white rounded-3xl shadow-lg border border-gray-100 p-6 md:p-10">
          <h2 className="text-2xl font-bold text-center mb-8">参加申込みフォーム</h2>
          
          {submitSuccess ? (
            <div className="text-center py-10">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 mb-6"><CheckCircle size={40} /></div>
              <h3 className="text-2xl font-bold text-gray-800 mb-4">お申込みありがとうございます</h3>
              <p className="text-gray-600">内容を確認後、運営事務局よりご連絡いたします。</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              {errorMsg && <div className="bg-red-50 text-red-600 p-4 rounded-lg flex items-start gap-2 text-sm font-medium"><Info size={18} className="mt-0.5 shrink-0" /><p>{errorMsg}</p></div>}
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">参加希望日 <span className="text-red-500 ml-1">*</span></label>
                <select name="eventId" value={selectedEventId} onChange={(e) => setSelectedEventId(e.target.value)} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500" required>
                  <option value="">選択してください</option>
                  {events.filter(e => e.remainingSlots > 0).map(e => (
                    <option key={e.id} value={e.id}>{e.dateStr} - {e.location}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div><label className="block text-sm font-bold text-gray-700 mb-2">氏名 <span className="text-red-500 ml-1">*</span></label><input type="text" name="name" value={formData.name} onChange={handleInputChange} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500" required placeholder="山田 太郎" /></div>
                <div><label className="block text-sm font-bold text-gray-700 mb-2">ふりがな <span className="text-red-500 ml-1">*</span></label><input type="text" name="kana" value={formData.kana} onChange={handleInputChange} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500" required placeholder="やまだ たろう" /></div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div><label className="block text-sm font-bold text-gray-700 mb-2">電話番号 <span className="text-red-500 ml-1">*</span></label><input type="tel" name="phone" value={formData.phone} onChange={handleInputChange} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500" required placeholder="090-1234-5678" /></div>
                <div><label className="block text-sm font-bold text-gray-700 mb-2">メールアドレス <span className="text-red-500 ml-1">*</span></label><input type="email" name="email" value={formData.email} onChange={handleInputChange} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500" required placeholder="example@email.com" /></div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">参加人数 <span className="text-red-500 ml-1">*</span></label>
                  <select name="participantsCount" value={formData.participantsCount} onChange={handleInputChange} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500" required>
                    {[1, 2, 3, 4].map(num => <option key={num} value={num}>{num}名</option>)}
                  </select>
                </div>
                <div><label className="block text-sm font-bold text-gray-700 mb-2">平均スコア（参考）</label><input type="text" name="avgScore" value={formData.avgScore} onChange={handleInputChange} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500" placeholder="例: 90〜100" /></div>
              </div>
              {Number(formData.participantsCount) > 1 && (
                <div><label className="block text-sm font-bold text-gray-700 mb-2">同伴者氏名（2名以上の場合） <span className="text-red-500 ml-1">*</span></label><textarea name="companions" value={formData.companions} onChange={handleInputChange} rows={2} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500" required placeholder="同伴者のお名前をご記入ください"></textarea></div>
              )}
              <div><label className="block text-sm font-bold text-gray-700 mb-2">その他、連絡事項</label><textarea name="notes" value={formData.notes} onChange={handleInputChange} rows={3} className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500" placeholder="ご質問など"></textarea></div>
              
              <div className="pt-4 border-t border-gray-100">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input type="checkbox" name="agreed" checked={formData.agreed} onChange={handleInputChange} className="mt-1 w-5 h-5 text-emerald-600 rounded focus:ring-emerald-500" />
                  <span className="text-sm text-gray-600 leading-relaxed">
                    プライバシーポリシーに同意して、申込みを行います。<br/>
                    ※ご記入いただいた個人情報は、本イベントの運営目的のみに使用いたします。
                  </span>
                </label>
              </div>
              <div className="pt-4">
                <button type="submit" disabled={isSubmitting || !formData.agreed} className={`w-full py-4 rounded-xl font-bold text-lg shadow-md transition ${isSubmitting || !formData.agreed ? 'bg-gray-300 text-gray-500 cursor-not-allowed' : 'bg-amber-500 text-white hover:bg-amber-600'}`}>
                  {isSubmitting ? '送信中...' : '上記の内容で申し込む'}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      <footer className="bg-gray-900 text-gray-400 py-12 px-4 text-center md:text-left relative">
        <div className="max-w-4xl mx-auto flex flex-col md:flex-row justify-between items-center md:items-start gap-8">
          <div>
            <h4 className="text-white text-xl font-bold mb-2">みんなの月例杯</h4>
            <p className="text-sm">運営：合同会社ONE FOR DREAM</p>
          </div>
        </div>
        <div className="max-w-4xl mx-auto mt-8 pt-8 border-t border-gray-800 text-center text-xs flex justify-between items-center">
          <p>Copyright © 2026 ONE FOR DREAM. All Rights Reserved.</p>
          {!user && (
            <button onClick={() => setShowLoginModal(true)} className="text-gray-700 hover:text-gray-400 transition">
              <Lock size={16} />
            </button>
          )}
        </div>
      </footer>

      {showLoginModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-sm relative">
            <button onClick={() => setShowLoginModal(false)} className="absolute top-4 right-4 text-gray-400 hover:text-gray-700"><X size={20}/></button>
            <h3 className="text-xl font-bold mb-4 text-center">管理者ログイン</h3>
            <form onSubmit={handleAdminLogin} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">メールアドレス</label>
                <input type="email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} className="w-full p-2 border rounded" required />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">パスワード</label>
                <input type="password" value={loginPass} onChange={(e) => setLoginPass(e.target.value)} className="w-full p-2 border rounded" required />
              </div>
              <button type="submit" className="w-full bg-emerald-600 text-white font-bold py-2 rounded hover:bg-emerald-700">ログイン</button>
            </form>
          </div>
        </div>
      )}

      {showEditModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-md relative my-8">
            <button onClick={() => setShowEditModal(false)} className="absolute top-4 right-4 text-gray-400 hover:text-gray-700"><X size={20}/></button>
            <h3 className="text-xl font-bold mb-4">{editingEvent.id ? '日程の編集' : '新規日程の追加'}</h3>
            <form onSubmit={handleSaveEvent} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">表示する日付 <span className="text-xs text-gray-500">例: 2026年12月7日（月）</span></label>
                <input type="text" value={editingEvent.dateStr || ''} onChange={e => setEditingEvent({...editingEvent, dateStr: e.target.value})} className="w-full p-2 border rounded" required />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">会場名</label>
                <input type="text" value={editingEvent.location || ''} onChange={e => setEditingEvent({...editingEvent, location: e.target.value})} className="w-full p-2 border rounded" required />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">料金表示 <span className="text-xs text-gray-500">例: 12,000円（プレー代込）</span></label>
                <input type="text" value={editingEvent.priceStr || ''} onChange={e => setEditingEvent({...editingEvent, priceStr: e.target.value})} className="w-full p-2 border rounded" required />
              </div>
              <div className="flex gap-4">
                <div className="flex-1">
                  <label className="block text-sm font-bold text-gray-700 mb-1">募集組数</label>
                  <input type="number" value={editingEvent.maxGroups || ''} onChange={e => setEditingEvent({...editingEvent, maxGroups: Number(e.target.value)})} className="w-full p-2 border rounded" required />
                </div>
                <div className="flex-1">
                  <label className="block text-sm font-bold text-gray-700 mb-1">募集人数（定員）</label>
                  <input type="number" value={editingEvent.maxParticipants || ''} onChange={e => setEditingEvent({...editingEvent, maxParticipants: Number(e.target.value)})} className="w-full p-2 border rounded" required />
                </div>
              </div>
              {editingEvent.id && (
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1">現在すでに申し込まれている人数</label>
                  <input type="number" value={editingEvent.currentParticipants || 0} onChange={e => setEditingEvent({...editingEvent, currentParticipants: Number(e.target.value)})} className="w-full p-2 border rounded bg-gray-50" />
                </div>
              )}
              <div className="pt-4 flex gap-2">
                <button type="button" onClick={() => setShowEditModal(false)} className="flex-1 bg-gray-200 text-gray-700 font-bold py-2 rounded hover:bg-gray-300">キャンセル</button>
                <button type="submit" className="flex-1 bg-blue-600 text-white font-bold py-2 rounded hover:bg-blue-700">保存する</button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
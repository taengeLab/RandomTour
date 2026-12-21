const $ = selector => document.querySelector(selector);
const map = $('#map');
const ctx = map.getContext('2d');
const card = $('aside');
const dialog = $('dialog');
const draw = $('#draw');
const pick = items => items[Math.floor(Math.random()*items.length)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const tiers = ['시·도','시·군·구','읍·면·동'];
const layers = levels.map(layer => layer.map(([name,d,center,ids,bounds]) =>
  ({name,path:new Path2D(d),center,ids,bounds})));

const labels = {
  서울:[210,119], 인천:[138,128], 경기:[231,154], 강원:[318,98],
  충북:[284,203], 충남:[185,223], 세종:[236,222], 대전:[248,251],
  경북:[359,232], 대구:[354,303], 울산:[410,335], 부산:[398,373],
  경남:[307,358], 전북:[218,310], 전남광주:[206,415], 제주:[173,565]
};
const descriptions = {
  서울:'고궁과 한강, 골목마다 다른 분위기를 즐길 수 있어요.',
  인천:'개항장 거리부터 서해의 섬과 갯벌까지 둘러보세요.',
  경기:'북한강을 따라 걷거나 수원 화성의 성곽길을 둘러보세요.',
  강원:'동해안의 해변과 태백산맥의 숲길을 함께 즐겨보세요.',
  충북:'단양의 석회암 절경과 충주호 주변 산책길로 떠나보세요.',
  충남:'백제의 흔적을 따라 걷고 서해안에서 노을을 만나보세요.',
  세종:'호수공원과 수목원 사이로 이어지는 산책길을 걸어보세요.',
  대전:'도심 속 수목원과 오래된 시장 골목을 함께 둘러보세요.',
  경북:'경주의 신라 유적부터 안동의 전통 마을까지 역사 여행을 즐겨보세요.',
  대구:'전통시장의 먹거리와 수성못의 저녁 풍경을 즐겨보세요.',
  울산:'태화강의 대숲과 동해의 바위 해안을 걸어보세요.',
  부산:'바다와 맞닿은 도시에서 해변 산책과 시장 먹거리를 즐겨보세요.',
  경남:'남해안의 항구 마을과 진주 남강의 풍경을 만나보세요.',
  전북:'한옥과 근대 건축물이 남은 골목에서 지역 음식을 맛보세요.',
  전남광주:'무등산 자락과 담양의 대숲, 남해안의 섬을 차례로 만나보세요.',
  제주:'화산섬의 오름과 검은 현무암 해안을 따라 걸어보세요.'
};
const abbreviations = {충청북도:'충북',충청남도:'충남',경상북도:'경북',경상남도:'경남',전남광주통합특별시:'전남광주'};
const shortName = area => abbreviations[area.name] ?? area.name.slice(0,2);
let overview = {x:235,y:302,z:1};
let view = overview;
let width,height,unit,ratio,level;
let visible = [], hits = [];
let activeId, hovered, selected, marker, animation, inspected;
const screen = ([x,y]) => [width/2+(x-view.x)*unit, height/2+(y-view.y)*unit];
const world = (x,y) => [view.x+(x-width/2)/unit,view.y+(y-height/2)/unit];
// Match the compact eastern-island layout in build_map.py.
function tripPoint({lat,lon}) {
  const offset = lon>131.5 ? 182 : lon>130 ? 109 : 0;
  return [(lon-124.5)*86-offset,(38.7-lat)*106];
}
const islands = [
  {name:'울릉도',center:tripPoint({lat:37.5,lon:130.86}),direction:-1,zoom:22},
  {name:'독도',center:tripPoint({lat:37.241,lon:131.867}),direction:1,zoom:100}
];
const mobile = () => width<=850 && height>550;

// Frame the mainland on phones. The western islands remain accessible on zoom.
const compactOverview = () => mobile() && view.z === 1;
const overviewFrame = new Path2D('M120 0H590V605H90V150H120Z');
function overviewScale() {
  // Reserve room for the header and the bottom controls, including the Jeju label.
  if (mobile()) return Math.min((width-24)/408,(height-222)/605);
  return Math.min((width-24)/466,(height-(height>550 ? 172 : 36))/605);
}

function resize() {
  width = map.clientWidth;
  height = map.clientHeight;
  overview = mobile()
    ? {x:284, y:302+34/overviewScale(), z:1}
    : {x:235, y:302, z:1};
  if (view.z === 1) view = overview;
  ratio = Math.min(devicePixelRatio,2);
  map.width = width*ratio;
  map.height = height*ratio;
  render();
}

function render() {
  unit = overviewScale()*view.z;
  level = view.z<2 ? 0 : view.z<6 ? 1 : 2;
  $('#level span').textContent = tiers[level];
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,width,height);
  const inView = ({bounds:[l,t,r,b]}) => {
    const [left,top] = screen([l,t]);
    const [right,bottom] = screen([r,b]);
    return right>=0 && bottom>=0 && left<=width && top<=height;
  };
  visible = layers[level].filter(inView);
  ctx.save();
  ctx.translate(width/2-view.x*unit,height/2-view.y*unit);
  ctx.scale(unit,unit);
  if (compactOverview()) ctx.clip(overviewFrame);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1/unit;
  ctx.strokeStyle = '#e0bba4';
  for (const area of visible) {
    const active = inspected ? inspected===area || inspected.ids.includes(area.ids[0]) : area.ids.includes(activeId);
    const excluded = seasonalIds && !area.ids.some(id=>seasonalIds.has(id));
    ctx.fillStyle = excluded ? '#e7dbd1' : active ? '#ffaa70' : area===hovered ? '#ffdfc6' : '#fff';
    ctx.fill(area.path,'evenodd');
    if (level>0) ctx.stroke(area.path);
  }
  // Keep province borders above local boundaries at a fixed screen width.
  ctx.strokeStyle = level===0 ? '#e0bba4' : '#bb8464';
  ctx.lineWidth = (level===0 ? 1.35 : 2.6)/unit;
  for (const province of layers[0]) {
    if (inView(province)) ctx.stroke(province.path);
  }
  ctx.restore();
  drawLabels();
  if (marker) {
    const [x,y] = screen(marker);
    ctx.save();
    ctx.translate(x,y);
    ctx.fillStyle = '#e9662b';
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 2;
    const pin = new Path2D('M0 0 Q-15 -15 -15 -25 A15 15 0 1 1 15 -25 Q15 -15 0 0');
    ctx.fill(pin);
    ctx.stroke(pin);
    ctx.fillStyle = 'white';
    ctx.beginPath();
    ctx.arc(0,-25,5,0,Math.PI*2);
    ctx.fill();
    ctx.restore();
  }
}

function drawLabels() {
  hits = [];
  const size = level ? 12 : Math.max(11,Math.min(15,unit*13));
  ctx.font = 'bold '+size+'px "Malgun Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const island of islands) {
    if (island.name==='울릉도' && level===2) continue;
    const [x,y] = screen(island.center);
    const half = ctx.measureText(island.name).width/2+4;
    const labelX = Math.max(half+5,Math.min(width-half-5,x));
    const labelY = y+island.direction*(island.name==='울릉도' ? 13+unit*5 : 16+unit*.24);
    if (x<0 || x>width || y<0 || y>height) continue;
    const color = hovered===island ? '#ad4215' : '#704935';
    if (island.name==='독도' && unit<14) {
      ctx.beginPath();
      ctx.arc(x,y,3.4,0,Math.PI*2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.strokeStyle = '#bb8464';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fff';
    ctx.strokeText(island.name,labelX,labelY);
    ctx.fillStyle = color;
    ctx.fillText(island.name,labelX,labelY);
    hits.push({x:labelX,y:labelY,half,area:island},{x,y,half:11,area:island});
  }
  for (const area of visible) {
    const name = level ? area.name.split(' ').at(-1) : shortName(area);
    const [x,y] = screen(level ? area.center : labels[name]);
    const half = ctx.measureText(name).width/2+3;
    if (x<half || y<10 || x>width-half || y>height-10) continue;
    if (y<85 && (x<260 || x>width-180)) continue;
    if (level && hits.some(h=>Math.abs(h.x-x)<h.half+half+18 && Math.abs(h.y-y)<34)) continue;
    if (name==='인천') {
      ctx.strokeStyle = '#d09876';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x+half,y);
      ctx.lineTo(...screen(area.center));
      ctx.stroke();
    }
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffffdf';
    ctx.strokeText(name,x,y);
    ctx.fillStyle = area===hovered ? '#ad4215' : '#704935';
    ctx.fillText(name,x,y);
    hits.push({x,y,half,area});
  }
}

function at(x,y) {
  const label = hits.find(h=>Math.abs(h.x-x)<=h.half && Math.abs(h.y-y)<=10);
  if (label) return label.area;
  const [a,b] = world(x,y);
  ctx.save();
  ctx.resetTransform();
  const inside = !compactOverview() || ctx.isPointInPath(overviewFrame,a,b);
  const area = inside && visible.find(({path,bounds:[l,t,r,d]}) =>
    a>=l && a<=r && b>=t && b<=d && ctx.isPointInPath(path,a,b,'evenodd'));
  ctx.restore();
  return area;
}

function fly(target, duration=850) {
  cancelAnimationFrame(animation);
  const start = performance.now();
  const from = view;
  function frame(time) {
    const t = reduced.matches ? 1 : Math.min(1,(time-start)/duration);
    const ease = t*t*(3-2*t);
    const z = from.z*(target.z/from.z)**ease;
    const pan = target.z===from.z ? ease : (1/from.z-1/z)/(1/from.z-1/target.z);
    view = t===1 && target.z===1 ? overview : {z,x:from.x+(target.x-from.x)*pan,y:from.y+(target.y-from.y)*pan};
    render();
    if (t<1) animation=requestAnimationFrame(frame);
  }
  animation=requestAnimationFrame(frame);
}

function focusArea([x,y], z, panel) {
  const pixelScale = unit/view.z*z;
  const offset = Math.min(width*.22,230);
  fly({x:x+(panel && !mobile() ? offset/pixelScale : 0),
       y:y+(panel && mobile() ? height*.16/pixelScale : 0),z});
}

function zoom(factor, x=width/2, y=height/2) {
  if (draw.disabled) return;
  cancelAnimationFrame(animation);
  const z = Math.max(1,Math.min(100,view.z*factor));
  const [a,b] = world(x,y);
  view = z===1 ? overview : {x:a+(view.x-a)*view.z/z,y:b+(view.y-b)*view.z/z,z};
  hovered = null;
  render();
}

function panel(info) {
  card.hidden = false;
  $('#status').hidden = true;
  $('#info').hidden = !info;
  $('#result').hidden = info;
  card.scrollTop = 0;
}

function townIntro(id,date) {
  const area = layers[2][id];
  const {places,restriction} = catalog[id];
  if (restriction) return restriction.reason;
  const [first,second] = visiblePlaces(id,date).filter(p=>!p.manual && !closedReason(catalog[id],p,date));
  if (!first) return date.season ? '선택한 날짜에 가능한 '+date.season.name+' 미션이 없어요.' : '선택한 날짜에 이용 가능한 여행지가 없어요. 다른 날짜를 선택해 보세요.';
  const town = area.name.split(' ').at(-1);
  const start = town+' 여행은 '+first.name+'에서 시작해 보세요.'+(first.about ? '\n'+first.about+'\n' : '');
  if (!second) {
    const adjacent = neighbors[id].slice(0,3).map(n=>layers[2][n].name.split(' ').at(-1));
    return start+(adjacent.length ? ' 이웃 지역은 '+adjacent.join(', ')+'입니다.' : '');
  }
  const east = (second.lon-first.lon)*111.32*Math.cos(first.lat*Math.PI/180);
  const north = (second.lat-first.lat)*111.2;
  const distance = Math.hypot(east,north);
  const length = distance<1 ? Math.round(distance*1000)+'m' : distance.toFixed(1)+'km';
  const direction = ['동','북동','북','북서','서','남서','남','남동'][(Math.round(Math.atan2(north,east)*4/Math.PI)+8)%8];
  return start+' '+direction+'쪽으로 직선 약 '+length+' 거리에 '+second.name+'도 있어요.';
}

function visiblePlaces(id,date) {
  const region = catalog[id];
  const active = [], info = [];
  for (const place of region.places) {
    if (missionsFor(region,place,date).length) active.push(place);
    else if (!date.season) info.push(place);
  }
  return active.concat(info);
}

function placeButton(id,place,date) {
  const region = catalog[id];
  const tasks = missionsFor(region,place,date);
  const button = document.createElement('button');
  const text = document.createElement('span');
  text.textContent = place.name;
  const note = document.createElement('small');
  const availability = region.restriction ? '방문 제한' :
    closedReason(region,place,date) || (tasks.length ? '미션 가능' : '장소 정보');
  note.textContent = place.kind+' · '+availability;
  text.append(note);
  button.append(text);
  button.disabled = Boolean(closedReason(region,place,date));
  button.onclick = () => showTrip(id,place);
  return button;
}

function inspect(area) {
  if (islands.includes(area)) {
    const id = catalog.findIndex(region=>region.places.some(p=>p.name===area.name));
    return showTrip(id,catalog[id].places.find(p=>p.name===area.name));
  }
  const current = layers.findIndex(layer=>layer.includes(area));
  const id = area.ids[0];
  const title = current ? area.name.split(' ').at(-1) : area.name;
  $('#place').textContent = title;
  $('#region').textContent = current ? area.name.slice(0,-title.length) : '지역 정보';
  const date = currentVisit();
  const towns = seasonalIds ? area.ids.filter(id=>seasonalIds.has(id)) : area.ids;
  $('#detail').textContent = current===2 ? townIntro(id,date) :
    (current===0 ? descriptions[shortName(area)]+' ' : '')+
    (date.season ? (towns.length ? date.season.name+' 미션이 있는 동네예요.' : '선택한 날짜에 가능한 미션이 없어요.') :
      current===0 ? '' : '궁금한 동네를 선택해 보세요.');
  const restriction = current===2 && catalog[id].restriction;
  $('#restriction').hidden = !restriction;
  if (restriction) {
    $('#restriction').href = restriction.source;
    $('#restriction').textContent = '출입 안내 확인 ↗';
  }
  const nearby = $('#nearby');
  nearby.replaceChildren();
  if (current===2) {
    for (const place of visiblePlaces(id,date)) {
      nearby.append(placeButton(id,place,date));
    }
  } else {
    const counts = new Map(towns.map(id=>[id,catalog[id].places.reduce((n,p)=>n+missionsFor(catalog[id],p,date).length,0)]));
    const list = [...towns].sort((a,b)=>counts.get(b)-counts.get(a));
    for (const town of list.slice(0,4)) {
      const button = document.createElement('button');
      button.textContent = layers[2][town].name.replace(area.name+' ','');
      button.onclick = () => inspect(layers[2][town]);
      nearby.append(button);
    }
    if (list.length>4) {
      const all = document.createElement('button');
      all.textContent = '전체 보기';
      all.onclick = () => openDirectory(area.ids);
      nearby.append(all);
    }
  }
  $('#explore').textContent = current<2 ? tiers[current+1]+' 보기' : '네이버 지도에서 보기 ↗';
  $('#explore').onclick = () => {
    if (current===2) return window.open('https://map.naver.com/p/search/'+encodeURIComponent(area.name),'_blank','noopener');
    closeCard();
    focusArea(area.center,current===0 ? 3 : 10,false);
  };
  marker = null;
  inspected = area;
  panel(true);
  focusArea(area.center,current===2 ? Math.max(view.z,14) : Math.max(view.z,[1.85,5][current]),true);
}

function mission() {
  const task = $('#task');
  const date = currentVisit();
  const options = missionsFor(catalog[activeId],selected,date);
  const next = pick(options.filter(m=>m.text!==task.textContent)) ?? options[0];
  $('.mission').hidden = !next;
  task.textContent = next?.text ?? '';
  const link = $('#missionSource');
  link.hidden = !next?.source || next.source===selected.source;
  if (!link.hidden) {
    link.href = next.source;
    link.textContent = link.hostname==='korean.visitkorea.or.kr' ? '한국관광공사 여행 정보 ↗' : '지역 여행 자료 ↗';
  }
  else link.removeAttribute('href');
  $('#again').hidden = options.length<2;
  $('#missionTitle').textContent = date.season ? date.season.name+' 한정 미션 · '+date.iso :
    date.iso===koreaToday() ? '오늘의 미션' : date.iso+' 미션';
  if (next && !next.periods && /축제|개장일|운영일|공연일|체험일/.test(next.text)) {
    $('#missionTitle').textContent += ' · 방문 전 일정 확인';
  }
}
function showTrip(id,place) {
  const region = catalog[id];
  const date = currentVisit();
  if (closedReason(region,place,date) || (date.season && !missionsFor(region,place,date).length)) return inspect(layers[2][id]);
  inspected = hovered = null;
  selected = place;
  activeId = id;
  marker = tripPoint(place);
  $('#region').textContent = layers[2][id].name;
  $('#place').textContent = place.name;
  $('#visit').textContent = [place.manual,place.about,place.address,place.hours].filter(Boolean).join('\n');
  $('#record').hidden = !place.source;
  const transport = $('#transport');
  transport.hidden = !place.transport;
  if (place.transport) {
    transport.textContent = place.transport[0]+' ↗';
    transport.href = place.transport[1];
  } else {
    transport.removeAttribute('href');
    transport.textContent = '';
  }
  if (place.source) $('#record').href = place.source;
  mission();
  panel(false);
  const [left,top,right,bottom] = layers[2][id].bounds;
  const span = Math.max(right-left,bottom-top);
  const target = Math.min(width,height)*.26/(span*unit/view.z);
  const island = islands.find(item=>item.name===place.name);
  focusArea(island?.center ?? marker,island?.zoom ?? Math.max(10,Math.min(60,target)),true);
}
const directory = $('#directory');
const travelDate = $('#date');
travelDate.value = koreaToday();
const seasonDialog = $('#seasonDialog');
const filterDate = $('#filterDate');
const filterButton = $('#filter');
const choices = [...document.querySelectorAll('#seasonChoices button')];
let seasonalIds = null;
let draftSeasonOnly = false;
let referenceDate;

function currentVisit() {
  return visitDate(travelDate.value,seasonalIds!==null);
}

function previewFilter() {
  const apply = $('#applySeason');
  if (!filterDate.value || !filterDate.validity.valid) {
    apply.disabled = true;
    apply.textContent = '여행 날짜를 선택해 주세요';
    return;
  }
  const date = visitDate(filterDate.value,draftSeasonOnly);
  for (const button of choices) button.setAttribute('aria-pressed',button.textContent===(date.season?.name ?? '일반'));
  $('#seasonHint').textContent = date.season ?
    date.month+'월에 가능한 '+date.season.name+' 한정 미션만 뽑아요. 날짜를 바꾸면 계절도 함께 바뀌어요.' :
    '계절을 선택하지 않으면 일반 미션만 뽑아요.';
  const count = drawPool(date).length;
  apply.disabled = !count;
  apply.textContent = count ? '적용하기' : '추첨 가능한 지역이 없어요';
}

filterButton.onclick = () => {
  draftSeasonOnly = seasonalIds!==null;
  referenceDate = travelDate.value;
  filterDate.value = referenceDate;
  previewFilter();
  seasonDialog.showModal();
};
choices.forEach((button,index)=>{
  button.onclick = () => {
    draftSeasonOnly = index!==0 && button.getAttribute('aria-pressed')!=='true';
    const date = visitDate(referenceDate);
    const season = draftSeasonOnly ? seasons[index-1] : null;
    filterDate.value = date.iso;
    if (season && !season.months.includes(date.month)) {
      const target = new Date(date.iso+'T00:00:00Z');
      target.setUTCMonth(season.months[0]-1,1);
      if (target.getTime()<Date.parse(referenceDate) && target.getUTCFullYear()<2035) {
        target.setUTCFullYear(target.getUTCFullYear()+1);
      }
      filterDate.value = target.toISOString().slice(0,10);
    }
    previewFilter();
  };
});
filterDate.oninput = () => {
  if (filterDate.value && filterDate.validity.valid) referenceDate = filterDate.value;
  previewFilter();
};
$('#seasonDialog .close').onclick = () => seasonDialog.close();
$('#applySeason').onclick = () => {
  travelDate.value = filterDate.value;
  seasonDialog.close();
  updateFilter(draftSeasonOnly);
  reset();
};

function updateFilter(seasonOnly) {
  const date = visitDate(travelDate.value,seasonOnly);
  seasonalIds = seasonOnly ? new Set(drawPool(date).map(entry=>entry.id)) : null;
  filterButton.classList.toggle('active',seasonOnly);
  $('#filter span').textContent = date.season?.name ?? '필터';
  render();
}
function updateStatus() {
  const date = currentVisit();
  $('#status').textContent = seasonalIds ?
    date.iso+' · '+date.season.name+' 한정 미션' : '지도에서 궁금한 지역을 눌러보세요';
}
const allIds = catalog.map((_,id)=>id);
let scope = allIds;
let limit;
const compact = text => text.replace(/\s/g,'').toLowerCase();
const searchIndex = catalog.map((r,id)=>compact([layers[2][id].name,...r.places.map(p=>p.name)].join('|')));

function refreshDirectory() {
  const date = currentVisit();
  const terms = $('#search').value.trim().split(/\s+/).map(compact);
  const ids = [], eligible = [], info = [];
  for (const id of scope) {
    if (seasonalIds && !seasonalIds.has(id)) continue;
    if (!terms.every(term=>searchIndex[id].includes(term))) continue;
    if (date.season) {
      const current = compact([layers[2][id].name,...visiblePlaces(id,date).map(p=>p.name)].join('|'));
      if (!terms.every(term=>current.includes(term))) continue;
    }
    ids.push(id);
    if (catalog[id].places.some(p=>!p.manual && missionsFor(catalog[id],p,date).length)) eligible.push(id);
    else info.push(id);
  }
  const summary = $('#summary');
  summary.textContent = !ids.length ? '조건에 맞는 지역이 없어요.' :
    !eligible.length ? '선택한 날짜에는 장소 정보만 볼 수 있어요.' :
    date.season ? date.season.name+' 한정 미션' : '';
  summary.hidden = !summary.textContent;
  const list = $('#matches');
  list.replaceChildren();
  for (const id of eligible.concat(info).slice(0,limit)) {
    const region = catalog[id];
    const button = document.createElement('button');
    button.textContent = layers[2][id].name;
    const note = document.createElement('small');
    const shown = visiblePlaces(id,date);
    note.textContent = region.restriction ? '출입 확인 필요 · 추첨 제외' :
      date.season ? shown.map(p=>p.name+' · '+missionsFor(region,p,date)[0].text).join(' / ') :
      (eligible.includes(id) ? '미션 · ' : '장소 정보 · ')+shown.map(p=>p.name).join(' · ');
    button.append(note);
    button.onclick = () => {
      directory.close();
      inspect(layers[2][id]);
    };
    list.append(button);
  }
  $('#more').hidden = ids.length<=limit;
}
function openDirectory(ids) {
  scope = ids;
  limit = 25;
  $('#search').value = '';
  refreshDirectory();
  directory.showModal();
  directory.scrollTop = 0;
  $('#search').focus();
}
$('#level').onclick = () => openDirectory(allIds);
$('#search').oninput = () => { limit=25; refreshDirectory(); };
$('#more').onclick = () => { limit+=25; refreshDirectory(); };
$('#directory .close').onclick = () => directory.close();
travelDate.onchange = () => {
  if (!travelDate.value || !travelDate.validity.valid) travelDate.value=koreaToday();
  updateFilter(seasonalIds!==null);
  updateStatus();
  refreshDirectory();
  if (!card.hidden) {
    if (inspected) inspect(inspected);
    else showTrip(activeId,selected);
  }
};
$('#town').onclick = () => inspect(layers[2][activeId]);
function closeCard() {
  card.hidden = true;
  marker = activeId = hovered = inspected = null;
  $('#status').hidden = view.z>1;
  updateStatus();
  render();
}
function reset() {
  if (draw.disabled) return;
  closeCard();
  $('#status').hidden = false;
  fly(overview,500);
}

const soundButton = $('#sound');
let soundOn = true;
let audio;
try { soundOn = localStorage.getItem('drawSound') !== 'off'; } catch {}
function updateSound() {
  soundButton.setAttribute('aria-pressed', String(soundOn));
  soundButton.title = soundOn ? '효과음 끄기' : '효과음 켜기';
}
function startAudio() {
  if (!soundOn || !window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  } catch { audio = null; }
}
soundButton.onclick = () => {
  soundOn = !soundOn;
  try { localStorage.setItem('drawSound', soundOn ? 'on' : 'off'); } catch {}
  updateSound();
  startAudio();
};
updateSound();

// A short pitch drop and a softer overtone give each tick a rounded attack.
function plop(hz, length = .105, delay = 0) {
  if (!soundOn || !audio || audio.state === 'closed') return;
  const time = audio.currentTime + delay;
  for (const [ratio, volume] of [[1,.115],[2.04,.022]]) {
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.frequency.setValueAtTime(hz * ratio * 1.38, time);
    tone.frequency.exponentialRampToValueAtTime(hz * ratio, time + .035);
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + .005);
    gain.gain.exponentialRampToValueAtTime(.0001, time + length);
    tone.connect(gain).connect(audio.destination);
    tone.start(time);
    tone.stop(time + length);
  }
}

draw.onclick = () => {
  const pool = drawPool(currentVisit());
  if (!pool.length) return openDirectory(allIds);
  const groups = Object.groupBy(pool,entry=>layers[2][entry.id].name.split(' ')[0]);
  const eligible = layers[0].filter(area=>groups[area.name]);
  $('#level').disabled = true;
  filterButton.disabled = true;
  cancelAnimationFrame(animation);
  view = overview;
  closeCard();
  startAudio();
  draw.disabled = true;
  $('#draw span').textContent = '뽑는 중';
  const start = performance.now();
  function step() {
    const elapsed = performance.now()-start;
    if (elapsed>=4995) {
      plop(523, .22);
      plop(784, .4, .115);
      draw.disabled = false;
      $('#draw span').textContent = '다시 뽑기';
      $('#level').disabled = false;
      filterButton.disabled = false;
      const entry = pick(pick(Object.values(groups)));
      showTrip(entry.id,pick(entry.places));
      return;
    }
    const area = pick(eligible.filter(a=>!a.ids.includes(activeId))) ?? eligible[0];
    activeId = area.ids[0];
    plop(320 + 90 * elapsed / 5000);
    $('#status').textContent = area.name;
    render();
    setTimeout(step,Math.min(5000-elapsed,reduced.matches ? 800 : 68+600*(elapsed/5000)**4));
  }
  step();
};

const fingers = new Map();
let origin;
const gap = () => {
  const [a,b] = [...fingers.values()];
  return Math.hypot(a.x-b.x,a.y-b.y);
};
map.onpointerdown = e => {
  if (draw.disabled) return;
  cancelAnimationFrame(animation);
  map.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId,e);
  origin = fingers.size===1 ? e : null;
};
map.onpointermove = e => {
  if (draw.disabled) return;
  const prev = fingers.get(e.pointerId);
  if (!prev) {
    const area = at(e.x,e.y);
    map.style.cursor = area ? 'pointer' : 'grab';
    if (hovered!==area) {
      hovered=area;
      render();
    }
    return;
  }
  if (origin && Math.hypot(origin.x-e.x,origin.y-e.y)>5) origin=null;
  const before = fingers.size===2 && gap();
  fingers.set(e.pointerId,e);
  if (before) {
    const [a,b] = [...fingers.values()];
    zoom(gap()/before,(a.x+b.x)/2,(a.y+b.y)/2);
  } else if (!origin && view.z>1) {
    view = {...view,x:view.x-(e.x-prev.x)/unit,y:view.y-(e.y-prev.y)/unit};
    render();
  }
};
map.onpointerup = e => {
  fingers.delete(e.pointerId);
  if (origin && !draw.disabled) {
    const area = at(e.x,e.y);
    if (area) inspect(area);
    else closeCard();
  }
  origin = null;
};
map.onpointercancel = e => { fingers.delete(e.pointerId); origin=null; };
map.onwheel = e => {
  e.preventDefault();
  zoom(Math.exp(-Math.sign(e.deltaY)*.22),e.x,e.y);
};
$('#plus').onclick = () => zoom(1.6);
$('#minus').onclick = () => zoom(1/1.6);
$('#reset').onclick = reset;
$('aside .close').onclick = closeCard;
$('#again').onclick = mission;
window.addEventListener('resize',resize);
resize();

const providers = ['네이버 지도','카카오맵','티맵','구글 지도'];
function navigate(provider) {
  const {name:place,lat,lon} = selected;
  const name = encodeURIComponent(place);
  const appname = encodeURIComponent(location.hostname || 'tour.local');
  const urls = [
    `nmap://route/car?dlat=${lat}&dlng=${lon}&dname=${name}&appname=${appname}`,
    `https://map.kakao.com/link/to/${name},${lat},${lon}`,
    `tmap://route?goalname=${name}&goalx=${lon}&goaly=${lat}`,
    `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`
  ];
  const android = /Android/i.test(navigator.userAgent);
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (provider === 1 || provider === 3) {
    window.open(urls[provider],'_blank','noopener');
  } else if (!android && !ios) {
    const web = provider === 0 ? 'https://map.naver.com/p/search/'+name : 'https://www.tmap.co.kr/';
    window.open(web,'_blank','noopener');
  } else if (android) {
    const [scheme,path] = urls[provider].split('://');
    const pkg = provider === 0 ? 'com.nhn.android.nmap' : 'com.skt.tmap.ku';
    location.href = `intent://${path}#Intent;scheme=${scheme};package=${pkg};end`;
  } else {
    location.href = urls[provider];
  }
}

let preferred;
try { preferred = localStorage.getItem('provider'); } catch {}
function updateRoute() {
  $('#route').textContent = preferred ? preferred+' 길찾기 ↗' : '길찾기 ↗';
  $('#change').hidden = !preferred;
}
function choose() {
  $('#destination').textContent = '현재 위치 → '+selected.name;
  $('#remember').checked = !!preferred;
  dialog.showModal();
}
providers.forEach((provider,index) => {
  const button = document.createElement('button');
  button.textContent = provider;
  button.onclick = () => {
    preferred = $('#remember').checked ? provider : '';
    try { localStorage.setItem('provider',preferred); } catch {}
    updateRoute();
    dialog.close();
    navigate(index);
  };
  $('#choices').append(button);
});
$('#change').onclick = choose;
$('#route').onclick = () => preferred ? navigate(providers.indexOf(preferred)) : choose();
$('dialog .close').onclick = () => dialog.close();
updateRoute();

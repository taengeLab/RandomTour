// 운영 변경은 아래 목록에 추가한다. code만 지정하면 지역 전체에 적용된다.
// 예시 {code:'1111053000', place:'장소명', mission:'미션 문구', from:'2026-01-01', until:'2026-01-31', reason:'시설 정비'}
const suspensions = [];

function koreaToday() {
  return new Date(Date.now()+9*3600000).toISOString().slice(0,10);
}

const seasons = [
  {name:'봄',months:[3,4,5]}, {name:'여름',months:[6,7,8]},
  {name:'가을',months:[9,10,11]}, {name:'겨울',months:[12,1,2]}
];

function visitDate(iso,seasonOnly=false) {
  const date = new Date(iso+'T00:00:00Z');
  const month = date.getUTCMonth()+1;
  const season = seasonOnly ? seasons.find(s=>s.months.includes(month)) : null;
  return {iso,day:date.getUTCDay(),month,season,
          number:date.getUTCDate(),holiday:holidaysKR[iso]};
}

function suspension(code,place,mission,date) {
  return suspensions.find(rule=>rule.code===code && (!rule.place || rule.place===place.name) &&
    (!rule.mission || rule.mission===mission?.text) &&
    (!rule.from || rule.from<=date.iso) && (!rule.until || rule.until>=date.iso))?.reason;
}

function shiftedClosure(day,date,firstWeek) {
  if (date.holiday) return false;
  const previous = new Date(date.iso+'T00:00:00Z');
  while (previous.getUTCDay()!==day) {
    previous.setUTCDate(previous.getUTCDate()-1);
    if (!holidaysKR[previous.toISOString().slice(0,10)]) return false;
  }
  return !firstWeek || previous.getUTCDate()<=7;
}

function outsideWeeklyHours(hours,date) {
  if (date.holiday && hours.includes('PH off')) return true;
  const weekdays = ['Su','Mo','Tu','We','Th','Fr','Sa'];
  const spans = [...hours.matchAll(/(Su|Mo|Tu|We|Th|Fr|Sa)-(Su|Mo|Tu|We|Th|Fr|Sa)\s+\d\d?:/g)];
  if (!spans.length) return false;
  return !spans.some(([,start,end])=>{
    const first = weekdays.indexOf(start);
    const last = weekdays.indexOf(end);
    return (date.day-first+7)%7 <= (last-first+7)%7;
  });
}

function localHoliday(rule,date) {
  if (rule.includes('1월1일') && date.iso.endsWith('-01-01')) return true;
  if (date.holiday==='설날' && /설날|설당일|명절/.test(rule)) return true;
  if (date.holiday==='추석' && /추석|명절/.test(rule)) return true;
  if (date.holiday && /연휴/.test(rule) && /^(설날|추석)/.test(date.holiday)) return true;
  const shifted = rule.match(/(?:매주|휴관|휴무)([일월화수목금토])(?:요일)?\([^)]*공휴일[^)]*다음/);
  if (shifted) return shiftedClosure('일월화수목금토'.indexOf(shifted[1]),date);
  if (date.holiday && rule.includes('공휴일') && !/공휴일제외|정상운영|정상개관/.test(rule)) return true;
  const day = '일월화수목금토'[date.day];
  const nth = ['첫째','둘째','셋째','넷째','다섯째'][Math.floor((date.number-1)/7)];
  const parts = rule.slice(2).replace(/째주?[+,](?=[첫둘셋넷다])/g,'째').split(/[+,/]/);
  return parts.some(part=>{
    if (part.includes('째')) return part.includes(nth) && part.endsWith(day) ||
      part.includes(nth) && part.endsWith(day+'요일');
    return part==='매주'+day || part===day || part===day+'요일' || part==='매주'+day+'요일';
  });
}

function closedReason(region,place,date) {
  if (region.restriction) return region.restriction.reason;
  const hold = suspension(region.code,place,null,date);
  if (hold) return hold;
  if (place.festival && ['신정연휴','설날','추석'].includes(date.holiday)) return '명절 휴관';
  if (place.shiftDay!==undefined && (place.noSubstitute ?
      date.day===place.shiftDay && !date.holiday : shiftedClosure(place.shiftDay,date,place.firstWeek))) return '정기 휴관';
  if (place.name==='부산 자갈치시장' && date.day===2 && Math.ceil(date.number/7)%2===1) return '정기 휴무';
  if (!place.hours) return '';
  if (outsideWeeklyHours(place.hours,date)) return '정기 휴무';
  const rule = place.hours.split(' · ')[0].replaceAll(' ','');
  if (rule.startsWith('장날') || (/시장|일장/.test(place.name) && /^\d+일(,\d+일)+$/.test(rule))) {
    const days = [...rule.matchAll(/(\d+)일/g)].map(match=>Number(match[1]));
    if (days.length>=2 && days.every(n=>n<=10)) {
      if (!days.includes((date.number-1)%10+1)) return '장날이 아니에요';
    } else if (days.length>2 && !days.includes(date.number)) return '장날이 아니에요';
  }
  if (/^휴[관무]/.test(rule) && localHoliday(rule,date)) return '정기 휴무';
  return '';
}

function missionsFor(region,place,date) {
  if (date.season && place.manual) return [];
  if (closedReason(region,place,date)) return [];
  return place.missions.filter(mission=>{
    if (Boolean(date.season)!==Boolean(mission.months)) return false;
    if (mission.months && !mission.months.includes(date.month)) return false;
    if (mission.periods && !mission.periods.some(([start,end])=>start<=date.iso && date.iso<=end)) return false;
    if (mission.closedDays?.includes(date.day) && place.shiftDay===undefined &&
        !(mission.holidayOpen && date.holiday)) return false;
    return !suspension(region.code,place,mission,date);
  });
}

// Only the region and then the location are drawn. Extra missions don't raise the odds.
function drawPool(date) {
  const pool = [];
  catalog.forEach((region,id)=>{
    const places = region.places.filter(p=>!p.manual && missionsFor(region,p,date).length);
    if (places.length) pool.push({id,places});
  });
  return pool;
}

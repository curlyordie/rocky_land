const dayMs=86400000;
const dubaiOffset=4*3600000;
const islamic=new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura-nu-latn',{timeZone:'Asia/Dubai',month:'numeric',day:'numeric'});

// Gregorian computus. The Easter window moves with Easter Sunday each year.
export function easterSunday(year) {
  const a=year%19, b=Math.floor(year/100), c=year%100, d=Math.floor(b/4), e=b%4;
  const f=Math.floor((b+8)/25), g=Math.floor((b-f+1)/3);
  const h=(19*a+b-d-g+15)%30, i=Math.floor(c/4), k=c%4;
  const l=(32+2*e+2*i-h-k)%7, m=Math.floor((a+11*h+22*l)/451);
  const n=h+l-7*m+114;
  return Date.UTC(year,Math.floor(n/31)-1,n%31+1);
}

export const celebrations={
  winter:{name:'Snow',topic:'Snow',question:'Why does the snow stick to the grass before it sticks to the road?',observation:'The grass has gone white and the street’s mostly clear. I wonder why it sticks to one before the other.'},
  halloween:{name:'Halloween',topic:'Jack-o’-lantern',question:'Why did people start carving lanterns for Halloween?',observation:'There are little orange lights by the doors. I wonder where the carved faces came from.',colors:['#ffa962','#972e78','#7657c3']},
  christmas:{name:'Christmas',topic:'Christmas tree',question:'Why do people bring an evergreen indoors for Christmas?',observation:'There are gifts under the tree and lights down the street. I wonder how bringing a tree indoors became a tradition.',colors:['#cc5368','#95dbc6','#ffd997']},
  easter:{name:'Easter',topic:'Easter egg',question:'How did painted eggs become part of Easter?',observation:'Someone has been putting painted eggs around the ward. I’d like to know how that started.',colors:['#e893ad','#f4cd84','#a7c4ef']},
  andrews:{name:'St Andrew’s Day',topic:'Flag of Scotland',question:'How did the white cross become Scotland’s flag?',observation:'There’s a white cross on blue outside. I wonder why it turns up at this time of year.',colors:['#3679ca','#f6f0da','#3679ca']},
  union:{name:'UAE Union Day',topic:'National Day (United Arab Emirates)',question:'What were the different emirates like before they formed the union?',observation:'There are red, white, green and black flags out today. What brought the emirates together?',colors:['#e75c60','#f3ecd6','#4cb185']},
  newyear:{name:'New Year',topic:'New Year',question:'Why do different cultures start the new year on different days?',observation:'Someone strung up gold lights for New Year. Funny how one night marks a whole new year.',colors:['#ffd58a','#b0bbf7','#f4e6cd']},
  eid:{name:'Eid',topic:'Eid al-Fitr',question:'What do people do when they get together for Eid?',observation:'There are little lanterns out for Eid. I wonder what a visit with family looks like on that day.',colors:['#ffcf78','#8adae0','#eaa9cf']},
  eidAdha:{name:'Eid al-Adha',topic:'Eid al-Adha',question:'Why is sharing food part of Eid al-Adha?',observation:'The lanterns are out. I’d like to know more about the meals people share at Eid.',colors:['#ffcf78','#8adae0','#eaa9cf']}
};

export function seasonAt(now=Date.now()) {
  const local=new Date(now+dubaiOffset);
  const year=local.getUTCFullYear(), month=local.getUTCMonth()+1, day=local.getUTCDate();
  const delta=(Date.UTC(year,month-1,day)-easterSunday(year))/dayMs;
  const events=[];
  if(month===12 && day<=26) events.push('christmas');
  if(month===10 && day>=28) events.push('halloween');
  if(month===11 && day>=28 && day<=30) events.push('andrews');
  if(month===12 && day>=1 && day<=3) events.push('union');
  if((month===12 && day>=29) || (month===1 && day<=2)) events.push('newyear');
  if(delta>=-6 && delta<=2) events.push('easter');
  const parts=islamic.formatToParts(now);
  const lunarMonth=Number(parts.find(part=>part.type==='month')?.value);
  const lunarDay=Number(parts.find(part=>part.type==='day')?.value);
  if(lunarMonth===10 && lunarDay<=3) events.push('eid');
  if(lunarMonth===12 && lunarDay>=10 && lunarDay<=13) events.push('eidAdha');
  const snow=month===12 && ![1,3].includes((day+year)%7);
  return {year,events,snow,key:events.join(',')+(snow ? ':snow' : '')};
}

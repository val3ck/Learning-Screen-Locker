import type {Trace} from './traces';

export const mediaTraces:Record<number,Trace>={
  3:{
    tool:'exif',files:{},
    media:{
      'plan-01.pdf':{source:'d3-draft',tags:{'PDF:Author':'Obriy Planning','PDF:Subject':'Blue pavilion / draft'}},
      'plan-02.pdf':{source:'d3-vendor',tags:{'PDF:Author':'Lihtar Studio','PDF:Subject':'Blue pavilion / sign mounting'}},
      'plan-03.pdf':{source:'d3-final',tags:{'PDF:Author':'Obriy Mobility','PDF:Subject':'Blue pavilion / passenger map / approved'}}
    },
    task:'У редакцію надійшли три PDF про синій павільйон. У полі Subject знайди затверджену схему для пасажирів. Який відділ вказано автором саме цієї версії?',
    label:'Назва відділу з поля Author',answer:'Obriy Mobility',
    hint:'Порівняй Subject та Author у кожному PDF. У темі затвердженої схеми має бути слово approved.',
    lesson:'Author показує підпис у властивостях PDF. Його можна змінити. Дозвіл на публікацію звір із текстом самої схеми.',
    solution:'exiftool -Subject -Author plan-01.pdf plan-02.pdf plan-03.pdf'
  },
  4:{
    tool:'exif',files:{},
    media:{
      'k21.pdf':{source:'d4-a',tags:{'PDF:CreateDate':'2026:09:09 15:40:00+03:00','PDF:ModifyDate':'2026:09:10 08:20:00+03:00'}},
      'k22.pdf':{source:'d4-noise',tags:{'PDF:CreateDate':'2026:09:10 11:00:00+03:00','PDF:ModifyDate':'2026:09:11 10:00:00+03:00'}},
      'k23.pdf':{source:'d4-b',tags:{'PDF:CreateDate':'2026:09:11 14:15:00+03:00','PDF:ModifyDate':'2026:09:11 18:05:00+03:00'}}
    },
    task:'З трьох актів відбери два про доступність. Лише один із них за метаданими PDF редагували наступного календарного дня після створення. Який файл додати до журналу змін?',
    label:'Назва файла з розширенням',answer:'k21.pdf',
    hint:'Відкрий акти й виключи пакування. Для двох інших порівняй CreateDate і ModifyDate в групі PDF. Дати на диску описують твої копії.',
    lesson:'Час створення, останнього редагування й публікації може різнитися. Ці позначки самі по собі не кажуть, що саме виправляли.',
    solution:'exiftool -FileName -PDF:CreateDate -PDF:ModifyDate k21.pdf k22.pdf k23.pdf'
  },
  9:{
    tool:'exif',files:{},
    media:{
      'p09-a.jpg':{source:'d9-original',tags:{Software:'FrameMill',ModifyDate:'2026:09:14 08:06:00'}},
      'p09-b.jpg':{source:'d9-original',tags:{Model:'Mayak F2','EXIF:SerialNumber':'MF2-7841',DateTimeOriginal:'2026:08:26 10:15:00',OffsetTimeOriginal:'+03:00','IPTC:OriginalTransmissionReference':'LM-42'}}
    },
    task:'Фотослужба шукає камеру, якою зробили кадр P-09. З двох копій вибери ту, у якій зберігся час зйомки разом зі зміщенням від UTC. Знайди серійний номер камери.',
    label:'Серійний номер камери',answer:'MF2-7841',
    hint:'Порівняй DateTimeOriginal, OffsetTimeOriginal і SerialNumber. Model позначає цілу серію камер.',
    lesson:'Редактор може видалити дані камери з копії. Відсутність EXIF у файлі для стрічки ще не доводить підробку.',
    solution:'exiftool -DateTimeOriginal -OffsetTimeOriginal -Model -SerialNumber p09-a.jpg p09-b.jpg'
  },
  10:{
    tool:'exif',files:{},
    media:{
      'wide.jpg':{source:'d10-photo',tags:{'IPTC:Keywords':'P-09|sector-K7|rehearsal',ImageDescription:'Northern view'}},
      'atlas.jpg':{source:'d10-map',tags:{'IPTC:Keywords':'sector-A2|sector-K7|sector-B6',ImageDescription:'Shelter survey'}}
    },
    task:'Фототека позначає сектори ключовими словами IPTC. Відшукай спільну позначку панорами wide.jpg і схеми atlas.jpg. Вона дасть зачіпку для пошуку в архіві.',
    label:'Спільне ключове слово повністю',answer:'sector-K7',
    hint:'Виведи групу IPTC для обох JPEG. Розділи значення Keywords за комами й знайди збіг.',
    lesson:'Спільна позначка пов’язує матеріали в каталозі. Розташування перевір за видимими орієнтирами на карті.',
    solution:'exiftool -IPTC:Keywords wide.jpg atlas.jpg'
  },
  11:{
    tool:'exif',files:{},
    media:{
      'layer-41.jpg':{source:'after',tags:{DateTimeOriginal:'2026:09:10 18:00:00',ModifyDate:'2026:09:10 18:25:00',OffsetTimeOriginal:'+03:00',OffsetTime:'+03:00'}},
      'layer-42.jpg':{source:'before',tags:{DateTimeOriginal:'2026:09:06 08:00:00',ModifyDate:'2026:09:10 19:10:00',OffsetTimeOriginal:'+03:00',OffsetTime:'+03:00'}}
    },
    task:'Редактор розставив шари за останньою зміною і переплутав порядок спорудження навісу. Який JPEG насправді зняли раніше, хоча відредагували пізніше?',
    label:'Назва файла з розширенням',answer:'layer-42.jpg',
    hint:'Порівняй DateTimeOriginal і ModifyDate саме з EXIF кожного шару. Перевір, чи збігається зміщення часового поясу.',
    lesson:'Для цих шарів порядок зйомки підтверджують підписи на схемах. Час редагування дав би зворотну послідовність і хибний висновок про демонтаж.',
    solution:'exiftool -FileName -EXIF:DateTimeOriginal -EXIF:ModifyDate -OffsetTimeOriginal -OffsetTime layer-41.jpg layer-42.jpg'
  }
};

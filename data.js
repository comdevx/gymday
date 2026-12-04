// Weekly plan. Day index follows Date#getDay(): 0 = Sunday ... 6 = Saturday.
// Photos: free-exercise-db (github.com/yuhonas/free-exercise-db), public domain (Unlicense).
// Every exercise named in the plan is its own card. `options` are alternatives to swap between
// (the first is the default); only cardio has more than one (pick one machine).
// Option fields: name, img (card photo), frames ([start, end] photos for the how-to view),
// pos (CSS object-position for the 16:9 crop), tips (short Thai form cues shown in the how-to view).
// The prescription target lives on the exercise. `extra: true` marks research-based additions (shown with a ท่าเสริม label).

// main = which of the two photos shows the exercise best on the card.
const photo = (id, main = 0) => ({
  img: `img/${id}_${main}.jpg`,
  frames: [`img/${id}_0.jpg`, `img/${id}_1.jpg`],
});

export const PLAN = {
  1: {
    name: 'วันจันทร์',
    focus: 'อก · ไหล่ · ขาหน้า',
    exercises: [
      { key: 'mon-chest', sets: 3, target: '10–12 ครั้ง', options: [
        { name: 'Chest Press', ...photo('Leverage_Chest_Press'), tips: [
          'ปรับเบาะให้ด้ามจับอยู่ระดับกลางอก',
          'ดันออกพร้อมหายใจออก แล้วผ่อนกลับช้าๆ 2–3 วินาที',
          'อย่าล็อกข้อศอกจนสุด',
        ] },
      ] },
      { key: 'mon-dbbench', sets: 3, target: '10–12 ครั้ง', options: [
        { name: 'Dumbbell Bench Press', ...photo('Dumbbell_Bench_Press'), tips: [
          'เท้าวางแน่นกับพื้น บีบสะบักเข้าหากัน',
          'ลดดัมเบลลงข้างอก ศอกกางประมาณ 45° จากลำตัว',
          'ดันขึ้นพร้อมหายใจออก',
        ] },
      ] },
      { key: 'mon-shoulder', sets: 3, target: '10–12 ครั้ง', options: [
        { name: 'Shoulder Press', ...photo('Dumbbell_Shoulder_Press'), tips: [
          'ใช้ดัมเบลหรือเครื่องก็ได้ นั่งหลังพิงพนัก เกร็งท้อง',
          'เริ่มที่ระดับหู ดันขึ้นเหนือศีรษะ',
          'อย่าแอ่นหลังตอนดัน',
        ] },
      ] },
      { key: 'mon-lateral', extra: true, sets: 3, target: '12–15 ครั้ง', options: [
        { name: 'Lateral Raise', ...photo('Side_Lateral_Raise', 1), tips: [
          'ดัมเบลเบาๆ ยืนตรง ศอกงอเล็กน้อย',
          'ยกออกด้านข้างถึงระดับไหล่ ไม่ต้องสูงกว่านั้น',
          'ลดลงช้าๆ อย่าเหวี่ยงตัว',
        ] },
      ] },
      { key: 'mon-legs', sets: 3, target: '12–15 ครั้ง', options: [
        { name: 'Leg Press', ...photo('Leg_Press'), pos: 'center 20%', tips: [
          'หลังและก้นแนบเบาะตลอด',
          'ลดลงจนเข่างอประมาณ 90° เข่าชี้ทางเดียวกับปลายเท้า',
          'อย่าล็อกเข่าตอนเหยียดขา',
        ] },
      ] },
      { key: 'mon-squat', sets: 3, target: '12–15 ครั้ง', options: [
        { name: 'Squat', ...photo('Barbell_Squat'), pos: 'center 0%', tips: [
          'มือใหม่เริ่มจากตัวเปล่าหรือถือดัมเบลก่อน ยังไม่ต้องใช้บาร์',
          'เท้ากว้างประมาณไหล่ นั่งลงเหมือนนั่งเก้าอี้ อกตั้ง ส้นเท้าติดพื้น',
          'เข่าไปทางเดียวกับปลายเท้า',
        ] },
      ] },
      { key: 'mon-calf', extra: true, sets: 3, target: '15–20 ครั้ง', options: [
        { name: 'Calf Raise', ...photo('Standing_Barbell_Calf_Raise', 1), tips: [
          'ใช้ดัมเบล เครื่อง หรือตัวเปล่าบนขั้นบันไดก็ได้',
          'เขย่งให้สุด ค้างครึ่งวินาที',
          'ลดส้นเท้าลงช้าๆ จนยืดน่อง',
        ] },
      ] },
      { key: 'mon-plank', sets: 3, target: '30–45 วินาที', options: [
        { name: 'Plank', ...photo('Plank', 1), pos: 'center 85%', tips: [
          'ศอกอยู่ใต้ไหล่ ลำตัวตรงจากหัวถึงส้นเท้า',
          'เกร็งท้องและก้น อย่าให้สะโพกตกหรือโด่ง',
          'หายใจปกติ อย่ากลั้นหายใจ',
        ] },
      ] },
    ],
  },
  2: {
    name: 'วันอังคาร',
    focus: 'วันพัก',
    rest: 'เดินเบาๆ หรือยืดเหยียดก็พอ',
  },
  3: {
    name: 'วันพุธ',
    focus: 'หลัง · แขน · ก้นและขาหลัง',
    exercises: [
      { key: 'wed-lat', sets: 3, target: '10–12 ครั้ง', options: [
        { name: 'Lat Pulldown', ...photo('Wide-Grip_Lat_Pulldown', 1), pos: '75% center', tips: [
          'จับบาร์กว้างกว่าไหล่เล็กน้อย',
          'ดึงบาร์ลงมาที่อกบน ไม่ใช่หลังคอ',
          'บีบสะบักลง แล้วผ่อนบาร์ขึ้นช้าๆ',
        ] },
      ] },
      { key: 'wed-row', sets: 3, target: '10–12 ครั้ง', options: [
        { name: 'Seated Cable Row', ...photo('Seated_Cable_Rows'), tips: [
          'หลังตรง อกตั้ง เข่างอเล็กน้อย',
          'ดึงด้ามจับเข้าหาท้อง บีบสะบัก',
          'อย่าเหวี่ยงตัวไปข้างหลัง',
        ] },
      ] },
      { key: 'wed-dbrow', sets: 3, target: '10–12 ครั้ง/ข้าง', options: [
        { name: 'Dumbbell Row', ...photo('One-Arm_Dumbbell_Row'), tips: [
          'มือและเข่าข้างหนึ่งวางบนม้านั่ง หลังขนานพื้น',
          'ดึงดัมเบลขึ้นข้างเอว ศอกชิดลำตัว',
          'ทำครบข้างหนึ่งแล้วสลับข้าง (นับเป็น 1 เซ็ต)',
        ] },
      ] },
      { key: 'wed-facepull', extra: true, sets: 3, target: '12–15 ครั้ง', options: [
        { name: 'Face Pull', ...photo('Face_Pull', 1), tips: [
          'ใช้เคเบิลกับเชือก ตั้งรอกระดับหน้า',
          'ดึงเชือกเข้าหาหน้า แยกมือออกข้างหู ศอกสูง',
          'บีบหลังไหล่ ผ่อนกลับช้าๆ',
        ] },
      ] },
      { key: 'wed-hinge', sets: 3, target: '12–15 ครั้ง', options: [
        { name: 'Romanian Deadlift', ...photo('Romanian_Deadlift'), tips: [
          'มือใหม่ใช้ดัมเบลเบาๆ ก่อน',
          'เข่างอนิดเดียว ดันสะโพกไปด้านหลัง ให้น้ำหนักไถลชิดขา',
          'หลังตรงตลอด ลดลงถึงแค่ตึงหลังขา แล้วบีบก้นยืนขึ้น',
        ] },
      ] },
      { key: 'wed-glute', sets: 3, target: '12–15 ครั้ง', options: [
        { name: 'Glute Bridge', ...photo('Barbell_Glute_Bridge'), tips: [
          'นอนหงาย ชันเข่า เท้ากว้างระดับสะโพก (ตัวเปล่าก่อนก็ได้)',
          'ดันส้นเท้า ยกสะโพกจนลำตัวตรง บีบก้นค้าง 1 วินาที',
          'อย่าแอ่นหลังส่วนล่าง',
        ] },
      ] },
      { key: 'wed-bicep', sets: 3, target: '12 ครั้ง', options: [
        { name: 'Bicep Curl', ...photo('Dumbbell_Bicep_Curl'), tips: [
          'ศอกแนบลำตัวและอยู่นิ่ง',
          'ม้วนขึ้นโดยไม่เหวี่ยงตัว',
          'ลดลงช้าๆ จนแขนเกือบเหยียดตึง',
        ] },
      ] },
      { key: 'wed-tricep', sets: 3, target: '12 ครั้ง', options: [
        { name: 'Tricep Pushdown', ...photo('Triceps_Pushdown'), tips: [
          'ศอกแนบลำตัว ขยับแค่ปลายแขน',
          'กดลงจนแขนเหยียด แล้วผ่อนขึ้นช้าๆ',
          'ยืนตรง ไม่โน้มตัวทับน้ำหนัก',
        ] },
      ] },
    ],
  },
  4: {
    name: 'วันพฤหัสบดี',
    focus: 'วันพัก',
    rest: 'คาร์ดิโอเบาๆ 20–30 นาที เช่น ปั่นจักรยานหรือเดินเร็ว',
  },
  5: {
    name: 'วันศุกร์',
    focus: 'Full Body + คาร์ดิโอปิดท้าย',
    exercises: [
      { key: 'fri-legs', sets: 3, target: '12 ครั้ง', options: [
        { name: 'Goblet Squat', ...photo('Goblet_Squat'), pos: 'center 60%', tips: [
          'ถือดัมเบลแนบอก ศอกชี้ลง',
          'นั่งลงลึกเท่าที่หลังยังตรง',
          'ดันส้นเท้ายืนขึ้น',
        ] },
      ] },
      { key: 'fri-lunge', sets: 3, target: '12 ครั้ง/ข้าง', options: [
        { name: 'Lunges', ...photo('Dumbbell_Lunges'), pos: 'center 40%', tips: [
          'ก้าวยาวพอให้เข่าทั้งสองข้างงอประมาณ 90°',
          'ลำตัวตั้งตรง เข่าหน้าไม่เลยปลายเท้ามาก',
          'ทำครบข้างหนึ่งแล้วสลับข้าง (นับเป็น 1 เซ็ต)',
        ] },
      ] },
      { key: 'fri-legcurl', extra: true, sets: 3, target: '10–12 ครั้ง', options: [
        { name: 'Leg Curl', ...photo('Seated_Leg_Curl', 1), tips: [
          'ปรับเบาะให้เข่าตรงกับแกนหมุนของเครื่อง',
          'งอเข่ากดเบาะลงจนสุด บีบหลังขา',
          'ผ่อนกลับช้าๆ อย่าให้น้ำหนักกระแทก',
        ] },
      ] },
      { key: 'fri-incline', sets: 3, target: '10–12 ครั้ง', options: [
        { name: 'Incline Dumbbell Press', ...photo('Incline_Dumbbell_Press'), tips: [
          'ปรับพนักเอียง 30–45°',
          'ลดดัมเบลลงข้างอกบน',
          'ดันขึ้นพร้อมหายใจออก',
        ] },
      ] },
      { key: 'fri-pull', sets: 3, target: '10–12 ครั้ง', options: [
        { name: 'Seated Cable Row', ...photo('Seated_Cable_Rows'), tips: [
          'หลังตรง อกตั้ง เข่างอเล็กน้อย',
          'ดึงด้ามจับเข้าหาท้อง บีบสะบัก',
          'อย่าเหวี่ยงตัวไปข้างหลัง',
        ] },
      ] },
      { key: 'fri-pullup', sets: 3, target: '10–12 ครั้ง', options: [
        { name: 'Assisted Pull-up', ...photo('Pullups', 1), tips: [
          'ใช้เครื่องช่วยดึงข้อ (Assisted) หรือยางยืดช่วยแรง',
          'ดึงจนคางพ้นบาร์ อกเข้าหาบาร์',
          'ลงช้าๆ จนแขนเกือบเหยียดตึง',
        ] },
      ] },
      { key: 'fri-hammer', extra: true, sets: 2, target: '12 ครั้ง', options: [
        { name: 'Hammer Curl', ...photo('Hammer_Curls', 1), tips: [
          'ถือดัมเบลแบบหันฝ่ามือเข้าหาตัว',
          'ศอกแนบลำตัว ม้วนขึ้นโดยไม่เหวี่ยง',
          'ได้ทั้งต้นแขนและแขนท่อนล่าง',
        ] },
      ] },
      { key: 'fri-overhead', extra: true, sets: 2, target: '12 ครั้ง', options: [
        { name: 'Overhead Triceps Extension', ...photo('Dumbbell_One-Arm_Triceps_Extension', 1), tips: [
          'ถือดัมเบลเหนือศีรษะ ต้นแขนชิดหู',
          'งอศอกลดดัมเบลลงหลังศีรษะ แล้วเหยียดขึ้น',
          'ทำทีละข้างหรือสองมือถือดัมเบลลูกเดียวก็ได้',
        ] },
      ] },
      { key: 'fri-cardio', sets: 1, adjustable: false, target: '15–20 นาที', options: [
        { name: 'Treadmill', ...photo('Walking_Treadmill'), pos: 'center 25%', tips: [
          'เดินเร็วหรือวิ่งเหยาะ ระดับที่ยังพูดเป็นประโยคได้',
          'เดินแล้วเบาไป ลองปรับความชัน 3–6%',
        ] },
        { name: 'Bike', ...photo('Bicycling_Stationary'), tips: [
          'ปรับเบาะให้เข่างอเล็กน้อยตอนเท้าอยู่ล่างสุด',
          'ปั่นสม่ำเสมอ เหนื่อยแค่ระดับที่ยังพูดได้',
        ] },
        { name: 'Elliptical', ...photo('Elliptical_Trainer'), pos: 'center 30%', tips: [
          'ยืนตรง จับด้ามเบาๆ',
          'ก้าวเต็มจังหวะ ใช้ทั้งแขนและขา',
        ] },
      ] },
    ],
  },
  6: {
    name: 'วันเสาร์',
    focus: 'วันพัก',
    rest: 'ฟื้นฟูร่างกาย หรือทำกิจกรรมเบาๆ',
  },
  0: {
    name: 'วันอาทิตย์',
    focus: 'วันพัก',
    rest: 'ฟื้นฟูร่างกาย หรือทำกิจกรรมเบาๆ',
  },
};

// Shown as the first card of every workout day (one dot, no photo).
export const WARMUP = {
  key: 'warmup',
  name: 'วอร์มอัพ 5–10 นาที',
  text: 'เดินเร็วหรือปั่นเบาๆ 5 นาที หมุนไหล่ หมุนสะโพก แล้วเล่นท่าแรกน้ำหนักเบาๆ 1 เซ็ต',
};

// Shown once at the bottom of every workout day.
export const TIPS = [
  'เลือกน้ำหนักที่ทำได้ครบจำนวนครั้ง โดย 2 ครั้งสุดท้ายรู้สึกหนัก แต่ท่ายังถูก',
  'ทำได้ครบเลขบนของช่วง (เช่น 12 ครั้ง) ทุกเซ็ต 2 ครั้งติด ค่อยเพิ่มน้ำหนักทีละนิด',
  'เจ็บแปลบที่ข้อต่อให้หยุดท่านั้นทันที ส่วนปวดเมื่อยกล้ามเนื้อเป็นเรื่องปกติ',
];

// Rest-day suggestion, shown under the rest line.
export const REST_TIP = 'นอนให้พอ 7–9 ชั่วโมง กล้ามเนื้อฟื้นตัวและโตตอนพัก ไม่ใช่ตอนเล่น';

// Display order of the week strip: Monday first.
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
export const SHORT = { 1: 'จ', 2: 'อ', 3: 'พ', 4: 'พฤ', 5: 'ศ', 6: 'ส', 0: 'อา' };

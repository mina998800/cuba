/* Cuba Burger — المنيو الكامل (مصدر واحد يستخدمه الموقع والسيرفر)
   الأسعار بالجنيه المصري، متأخوذة من صورة المنيو اللي بعتها صاحب المطعم */
(function (root, factory) {
  const menu = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = menu;
  else root.CUBA_MENU = menu;
})(typeof self !== 'undefined' ? self : this, function () {
  return {
    currency: 'جنيه',
    categories: [
      { id: 'beef', name: 'برجر لحمة' },
      { id: 'chicken', name: 'برجر فراخ' },
      { id: 'noodles', name: 'نودلز' },
      { id: 'extras', name: 'إضافات' },
      { id: 'sauces', name: 'صوصات' },
    ],
    items: [
      // ---------- برجر لحمة ----------
      { id: 'classic-beef', cat: 'beef', name: 'كلاسيك برجر', price: 100,
        desc: 'قطعة برجر + صوص شيم + مايونيز + خس + طماطم + بصل' },
      { id: 'mexican', cat: 'beef', name: 'ميكسيكان هالبينو برجر', price: 125,
        desc: 'قطعة برجر + مكس تشيز + هالبينو + صوص شيم + باربيكيو صوص + خس + طماطم + بصل' },
      { id: 'cuba-beef', cat: 'beef', name: 'كوبا برجر', price: 135,
        desc: 'قطعة برجر + صوص شيم + سموك تركي + موتزاريلا ستكس + تيستي صوص + خس + طماطم + بصل' },
      { id: 'hawaii', cat: 'beef', name: 'هاواي تشيز برجر', price: 130,
        desc: 'قطعة برجر + أناناس مشوي + صوص شيم + سموك بيف + باربيكيو صوص + خس + طماطم + بصل' },
      { id: 'mega', cat: 'beef', name: 'ميجا برجر', price: 140,
        desc: 'قطعة برجر + صوص شيم + مشروم + مايونيز + موتزاريلا ستكس + حلقات بصل + تيستي صوص' },
      { id: 'juicy-lucy', cat: 'beef', name: 'جوسي لوسي برجر', price: 125,
        desc: 'قطعة برجر محشو ميكس تشيز + صوص شيم + سموك تركي + مايونيز + خس + طماطم + بصل' },
      { id: 'cheese-burger', cat: 'beef', name: 'تشيز برجر', price: 125,
        desc: 'قطعة برجر + أمريكان تشيز + مايونيز + خس + طماطم + بصل' },
      { id: 'country-club', cat: 'beef', name: 'كانتري كلوب برجر', price: 130,
        desc: 'قطعة برجر + صوص شيم + حلقات بصل + سموك بيف + تيستي صوص + مايونيز + خس + طماطم' },

      // ---------- برجر فراخ ----------
      { id: 'cuba-chicken', cat: 'chicken', name: 'كوبا تشيكن', price: 115,
        desc: 'قطعة فراخ كرسبي + صوص شيم + سموك تركي + موتزاريلا ستكس + مايونيز + خس + طماطم + بصل' },
      { id: 'cuba-chicken-ranch', cat: 'chicken', name: 'كوبا تشيكن رانش', price: 125,
        desc: 'قطعة فراخ كرسبي + صوص شيم + رانش صوص + سموك تركي + موتزاريلا ستكس + مايونيز + خس + طماطم + بصل' },
      { id: 'classic-crispy', cat: 'chicken', name: 'كلاسيك كرسبي', price: 90,
        desc: 'قطعة فراخ كرسبي + صوص شيم + مايونيز + خس + طماطم + بصل' },

      // ---------- نودلز (وسط M / كبير L) ----------
      { id: 'noodles-chicken', cat: 'noodles', name: 'نودلز دجاج', sizes: { M: 85, L: 115 } },
      { id: 'noodles-shrimp', cat: 'noodles', name: 'نودلز جمبري', soon: true, sizes: { M: null, L: null } },
      { id: 'noodles-beef', cat: 'noodles', name: 'نودلز لحمة', sizes: { M: 95, L: 125 } },
      { id: 'noodles-sausage', cat: 'noodles', name: 'نودلز سجق', isNew: true, sizes: { M: 100, L: 125 } },
      { id: 'noodles-veg', cat: 'noodles', name: 'نودلز خضروات', sizes: { M: 70, L: 95 } },

      // ---------- إضافات ----------
      { id: 'fries', cat: 'extras', name: 'فرايز', price: 20 },
      { id: 'cheese-fries', cat: 'extras', name: 'شيز فرايز', price: 40 },
      { id: 'jalapeno-fries', cat: 'extras', name: 'شيز هالبينو فرايز', price: 45 },
      { id: 'mozzarella-sticks', cat: 'extras', name: '٣ موتزاريلا ستيكس', price: 40 },
      { id: 'cheese-bites', cat: 'extras', name: '٣ شيز بايتس', price: 40, isNew: true },
      { id: 'combo-addon-item', cat: 'extras', name: 'إضافة كومبو', price: 45 },
      { id: 'jalapeno-bites', cat: 'extras', name: '٣ هالبينو بايتس', price: 45, isNew: true },
      { id: 'onion-rings', cat: 'extras', name: '٣ حلقات بصل', price: 35 },
      { id: 'potato-corners', cat: 'extras', name: '٣ كورنر بطاطس', price: 40, isNew: true },
      { id: 'soft-drink', cat: 'extras', name: 'سوفت درينك', price: 25 },

      // ---------- إضافة صوصات ----------
      { id: 'sauce-cheddar', cat: 'sauces', name: 'صوص شيدر', price: 15 },
      { id: 'sauce-ranch', cat: 'sauces', name: 'صوص رانش', price: 20 },
      { id: 'sauce-bbq', cat: 'sauces', name: 'صوص باربيكيو', price: 20 },
      { id: 'sauce-tasty', cat: 'sauces', name: 'صوص تيستي', price: 20 },
      { id: 'sauce-buffalo', cat: 'sauces', name: 'صوص بافلو', price: 20 },
      { id: 'sauce-mix', cat: 'sauces', name: 'مكس صوصات', price: 80 },
    ],
    // إضافات بتتعرض جوه صفحة البرجر (مش موجودة لوحدها في المنيو غير كده)
    addons: {
      beef: [
        { id: 'double-beef', name: 'دابل برجر', price: 70 },
        { id: 'combo', name: 'إضافة كومبو', price: 45 },
      ],
      chicken: [
        { id: 'double-chicken', name: 'دابل تشيكن', price: 60 },
        { id: 'combo', name: 'إضافة كومبو', price: 45 },
      ],
      sauces: [
        { id: 'sauce-cheddar', name: 'صوص شيدر', price: 15 },
        { id: 'sauce-ranch', name: 'صوص رانش', price: 20 },
        { id: 'sauce-bbq', name: 'صوص باربيكيو', price: 20 },
        { id: 'sauce-tasty', name: 'صوص تيستي', price: 20 },
        { id: 'sauce-buffalo', name: 'صوص بافلو', price: 20 },
      ],
    },
  };
});

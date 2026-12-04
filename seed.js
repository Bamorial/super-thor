// Starting foods, drinks and exercises for a new install. Everything can be edited or deleted.
import { drinkKcal100 } from "./calc.js";

// cat: category for browsing (foods you add yourself have none and show under "Mine")
const food = (cat, name, unit, kcal, protein, carbs, fat) => ({ cat, name, unit, kcal, protein, carbs, fat, abv: 0 });
const drink = (name, abv, carbs) => ({ cat: "alcohol", name, unit: "ml", kcal: Math.round(drinkKcal100(abv, carbs)), protein: 0, carbs, fat: 0, abv });

export const CATEGORIES = [
  ["veg", "Vegetables"], ["fruit", "Fruit"], ["meat", "Meat & fish"], ["dairy", "Dairy & eggs"], ["grains", "Grains & bread"],
  ["legumes", "Legumes & nuts"], ["fats", "Oils & fats"], ["sauces", "Sauces"], ["snacks", "Snacks & sweets"], ["drinks", "Drinks"], ["alcohol", "Alcohol"],
];

// Values per 100 g (100 ml for drinks, 1 piece where marked "pc"), average values from food tables.
const V = (n, k, p, c, f, u = "g") => food("veg", n, u, k, p, c, f);
const Fr = (n, k, p, c, f, u = "g") => food("fruit", n, u, k, p, c, f);
const M = (n, k, p, c, f) => food("meat", n, "g", k, p, c, f);
const D = (n, k, p, c, f, u = "g") => food("dairy", n, u, k, p, c, f);
const G = (n, k, p, c, f, u = "g") => food("grains", n, u, k, p, c, f);
const L = (n, k, p, c, f) => food("legumes", n, "g", k, p, c, f);
const O = (n, k, p, c, f) => food("fats", n, "g", k, p, c, f);
const Sa = (n, k, p, c, f) => food("sauces", n, "g", k, p, c, f);
const Sn = (n, k, p, c, f) => food("snacks", n, "g", k, p, c, f);
const Dr = (n, k, p, c, f) => food("drinks", n, "ml", k, p, c, f);

export const FOODS = [
  food("dairy", "Egg", "pc", 72, 6.3, 0.4, 4.8),
  food("fruit", "Banana", "pc", 105, 1.3, 27, 0.4),
  food("grains", "Bread (slice)", "pc", 80, 3, 14, 1),
  food("meat", "Chicken breast, cooked", "g", 165, 31, 0, 3.6),
  food("grains", "Rice, cooked", "g", 130, 2.7, 28, 0.3),
  food("grains", "Oats", "g", 389, 16.9, 66, 6.9),
  food("dairy", "Greek yogurt 2%", "g", 73, 9.9, 3.9, 2),
  food("fats", "Olive oil", "g", 884, 0, 0, 100),
  food("dairy", "Milk 1.5%", "ml", 46, 3.4, 4.8, 1.5),
  drink("Beer (5%)", 5, 3.6),
  drink("Light beer (4%)", 4, 2),
  drink("Red wine (13%)", 13, 2.6),
  drink("White wine (12%)", 12, 2.6),
  drink("Prosecco (11%)", 11, 1.5),
  drink("Cider (5%)", 5, 7),
  drink("Vodka (40%)", 40, 0),
  drink("Whisky (40%)", 40, 0),
  drink("Gin (40%)", 40, 0),
  drink("Rum (40%)", 40, 0),
  drink("Gin & tonic (8%)", 8, 6),
  drink("Aperol spritz (8%)", 8, 6),
  // vegetables (raw unless noted)
  V("Tomato", 18, 0.9, 3.9, 0.2), V("Cherry tomatoes", 18, 0.9, 3.9, 0.2), V("Cucumber", 15, 0.7, 3.6, 0.1),
  V("Bell pepper, red", 31, 1, 6, 0.3), V("Bell pepper, green", 20, 0.9, 4.6, 0.2), V("Onion", 40, 1.1, 9.3, 0.1),
  V("Red onion", 40, 1.1, 9.3, 0.1), V("Garlic", 149, 6.4, 33, 0.5), V("Carrot", 41, 0.9, 9.6, 0.2),
  V("Potato, raw", 77, 2, 17, 0.1), V("Potato, boiled", 87, 1.9, 20, 0.1), V("Potato, baked", 93, 2.5, 21, 0.1),
  V("Mashed potatoes", 113, 1.9, 15, 5), V("Sweet potato, baked", 90, 2, 21, 0.2), V("Broccoli", 34, 2.8, 6.6, 0.4),
  V("Cauliflower", 25, 1.9, 5, 0.3), V("Spinach", 23, 2.9, 3.6, 0.4), V("Lettuce", 15, 1.4, 2.9, 0.2),
  V("Rocket / arugula", 25, 2.6, 3.7, 0.7), V("Cabbage", 25, 1.3, 5.8, 0.1), V("Sauerkraut", 19, 0.9, 4.3, 0.1),
  V("Zucchini", 17, 1.2, 3.1, 0.3), V("Eggplant", 25, 1, 5.9, 0.2), V("Mushrooms", 22, 3.1, 3.3, 0.3),
  V("Green beans", 31, 1.8, 7, 0.2), V("Green peas", 81, 5.4, 14, 0.4), V("Sweet corn", 86, 3.3, 19, 1.4),
  V("Avocado", 160, 2, 8.5, 14.7), V("Celery", 16, 0.7, 3, 0.2), V("Beetroot", 43, 1.6, 9.6, 0.2),
  V("Radish", 16, 0.7, 3.4, 0.1), V("Leek", 61, 1.5, 14, 0.3), V("Asparagus", 20, 2.2, 3.9, 0.1),
  V("Kale", 49, 4.3, 8.8, 0.9), V("Pumpkin", 26, 1, 6.5, 0.1), V("Olives", 115, 0.8, 6.3, 10.7),
  V("Pickled cucumbers", 11, 0.3, 2.3, 0.2), V("Mixed salad", 17, 1.3, 3.3, 0.2), V("Frozen mixed vegetables", 65, 2.9, 13, 0.5),
  // fruit
  Fr("Apple (medium)", 95, 0.5, 25, 0.3, "pc"), Fr("Apple", 52, 0.3, 14, 0.2), Fr("Orange (medium)", 62, 1.2, 15.4, 0.2, "pc"),
  Fr("Orange", 47, 0.9, 12, 0.1), Fr("Mandarin", 47, 0.7, 11.7, 0.3, "pc"), Fr("Pear (medium)", 101, 0.6, 27, 0.2, "pc"),
  Fr("Kiwi", 46, 0.8, 11, 0.4, "pc"), Fr("Peach", 59, 1.4, 14.3, 0.4, "pc"), Fr("Plum", 30, 0.5, 7.5, 0.2, "pc"),
  Fr("Grapes", 69, 0.7, 18, 0.2), Fr("Strawberries", 32, 0.7, 7.7, 0.3), Fr("Blueberries", 57, 0.7, 14.5, 0.3),
  Fr("Raspberries", 52, 1.2, 12, 0.7), Fr("Cherries", 63, 1.1, 16, 0.2), Fr("Watermelon", 30, 0.6, 7.6, 0.2),
  Fr("Melon", 34, 0.8, 8.2, 0.2), Fr("Pineapple", 50, 0.5, 13, 0.1), Fr("Mango", 60, 0.8, 15, 0.4),
  Fr("Lemon", 29, 1.1, 9.3, 0.3), Fr("Grapefruit", 42, 0.8, 10.7, 0.1), Fr("Apricot", 48, 1.4, 11, 0.4),
  Fr("Pomegranate", 83, 1.7, 18.7, 1.2), Fr("Banana (100 g)", 89, 1.1, 23, 0.3), Fr("Dates, dried", 282, 2.5, 75, 0.4),
  Fr("Raisins", 299, 3.1, 79, 0.5), Fr("Dried apricots", 241, 3.4, 63, 0.5),
  // meat and fish (cooked unless noted)
  M("Chicken breast, raw", 120, 22.5, 0, 2.6), M("Chicken thigh, cooked", 209, 26, 0, 10.9), M("Chicken wings, cooked", 290, 26.9, 0, 19.5),
  M("Chicken drumstick, cooked", 172, 28.3, 0, 5.7), M("Turkey breast, cooked", 147, 30, 0, 2), M("Turkey ham / slices", 104, 17, 2, 3),
  M("Ground beef 10% fat, raw", 176, 20, 0, 10), M("Ground beef 20% fat, raw", 254, 17.2, 0, 20), M("Ground beef, cooked", 250, 25.9, 0, 15.5),
  M("Beef steak, cooked", 217, 26, 0, 12), M("Minced pork, raw", 263, 16.9, 0, 21.2), M("Pork loin, cooked", 242, 27.3, 0, 13.9),
  M("Pork shoulder, cooked", 269, 23.3, 0, 19), M("Pork ribs, cooked", 361, 26.4, 0, 27.5), M("Lamb, cooked", 294, 25, 0, 21),
  M("Bacon, cooked", 541, 37, 1.4, 42), M("Ham, sliced", 145, 21, 1.5, 6), M("Salami", 380, 22, 1.5, 31),
  M("Sausages, cooked", 325, 18.5, 1.4, 27), M("Hot dog / frankfurter", 290, 10.3, 4.2, 26), M("Chicken liver, cooked", 167, 24.5, 0.9, 6.5),
  M("Salmon, cooked", 206, 22, 0, 12.3), M("Smoked salmon", 117, 18.3, 0, 4.3), M("Tuna, canned in water", 116, 25.5, 0, 0.8),
  M("Tuna, canned in oil (drained)", 198, 29, 0, 8.2), M("Cod, cooked", 105, 23, 0, 0.9), M("Tilapia, cooked", 128, 26, 0, 2.7),
  M("Mackerel, cooked", 262, 24, 0, 17.8), M("Sardines in oil", 208, 24.6, 0, 11.5), M("Shrimp, cooked", 99, 24, 0.2, 0.3),
  // dairy and eggs
  D("Egg (100 g)", 143, 12.6, 0.7, 9.5), D("Egg white", 52, 11, 0.7, 0.2), D("Milk 3.5%", 61, 3.2, 4.8, 3.3, "ml"),
  D("Skim milk", 34, 3.4, 5, 0.1, "ml"), D("Plain yogurt 3.5%", 61, 3.5, 4.7, 3.3), D("Greek yogurt 0%", 59, 10.3, 3.6, 0.4),
  D("Greek yogurt 5%", 93, 9, 3.6, 5), D("Skyr", 63, 11, 4, 0.2), D("Cottage cheese 4%", 98, 11, 3.4, 4.3),
  D("Cottage cheese 2%", 81, 10.5, 4.8, 2.3), D("Ricotta", 174, 11.3, 3, 13), D("Cheddar", 403, 24.9, 1.3, 33.1),
  D("Mozzarella", 300, 22.2, 2.2, 22.4), D("Parmesan", 392, 35.8, 3.2, 25.8), D("Feta", 264, 14.2, 4.1, 21.3),
  D("Gouda / Edam", 356, 25, 2.2, 27.4), D("Cream cheese", 342, 5.9, 4.1, 34.2), D("Butter", 717, 0.9, 0.1, 81.1),
  D("Sour cream 20%", 198, 2.4, 4.6, 19.4), D("Heavy cream 35%", 340, 2.8, 2.7, 36, "ml"), D("Whey protein powder", 400, 80, 8, 6),
  // grains, bread, pasta
  G("Pasta, dry", 371, 13, 75, 1.5), G("Pasta, cooked", 158, 5.8, 31, 0.9), G("Rice, dry", 365, 7.1, 80, 0.7),
  G("Brown rice, cooked", 123, 2.7, 25.6, 1), G("Bread, white (100 g)", 265, 9, 49, 3.2), G("Bread, whole wheat (100 g)", 247, 13, 41, 3.4),
  G("Tortilla wrap", 306, 8, 51, 7.5), G("Bagel", 257, 10, 50, 1.6), G("Couscous, cooked", 112, 3.8, 23, 0.2),
  G("Quinoa, cooked", 120, 4.4, 21.3, 1.9), G("Bulgur, cooked", 83, 3.1, 18.6, 0.2), G("Noodles, cooked", 138, 4.5, 25, 2.1),
  G("Cornflakes", 357, 7.5, 84, 0.4), G("Muesli", 360, 10, 66, 6), G("Granola", 471, 10.5, 64, 20),
  G("Flour, wheat", 364, 10.3, 76, 1), G("Rice cakes", 387, 8.2, 81.5, 2.8), G("Croissant", 406, 8.2, 45.8, 21),
  G("Pizza margherita", 266, 11.4, 33, 10), G("French fries", 312, 3.4, 41, 15),
  // legumes, nuts, seeds
  L("Lentils, cooked", 116, 9, 20, 0.4), L("Chickpeas, cooked", 164, 8.9, 27.4, 2.6), L("Black beans, cooked", 132, 8.9, 23.7, 0.5),
  L("Kidney beans, cooked", 127, 8.7, 22.8, 0.5), L("Baked beans", 94, 4.8, 15, 0.4), L("Tofu, firm", 144, 17.3, 2.8, 8.7),
  L("Hummus", 166, 7.9, 14.3, 9.6), L("Almonds", 579, 21.2, 21.6, 49.9), L("Walnuts", 654, 15.2, 13.7, 65.2),
  L("Peanuts", 567, 25.8, 16.1, 49.2), L("Cashews", 553, 18.2, 30.2, 43.9), L("Hazelnuts", 628, 15, 16.7, 60.8),
  L("Pistachios", 560, 20.2, 27.2, 45.3), L("Peanut butter", 588, 25, 20, 50), L("Sunflower seeds", 584, 20.8, 20, 51.5),
  L("Chia seeds", 486, 16.5, 42.1, 30.7),
  // oils and fats
  O("Sunflower oil", 884, 0, 0, 100), O("Coconut oil", 892, 0, 0, 99), O("Mayonnaise", 680, 1, 0.6, 75),
  // sauces and condiments
  Sa("Ketchup", 101, 1, 25.8, 0.1), Sa("Mustard", 60, 3.7, 5.8, 3.3), Sa("Soy sauce", 53, 8.1, 4.9, 0.6),
  Sa("Tomato passata", 29, 1.3, 5.5, 0.2), Sa("Pasta sauce (tomato)", 50, 1.4, 7.9, 1.5), Sa("Pesto", 450, 5, 6, 45),
  Sa("BBQ sauce", 172, 0.8, 41, 0.6), Sa("Sweet chili sauce", 230, 0.3, 56, 0.4), Sa("Sriracha", 93, 1.9, 19, 0.9),
  Sa("Salsa", 36, 1.5, 7, 0.2), Sa("Guacamole", 150, 2, 8.6, 13), Sa("Tzatziki", 94, 4, 4, 7),
  Sa("Garlic sauce", 450, 1, 6, 47), Sa("Caesar dressing", 450, 2, 4, 47), Sa("Balsamic vinegar", 88, 0.5, 17, 0),
  Sa("Honey", 304, 0.3, 82, 0), Sa("Sugar", 387, 0, 100, 0), Sa("Jam", 278, 0.4, 69, 0.1),
  Sa("Maple syrup", 260, 0, 67, 0.1), Sa("Nutella", 539, 6.3, 57.5, 30.9),
  // snacks and sweets
  Sn("Dark chocolate 70%", 598, 7.8, 46, 42.6), Sn("Milk chocolate", 535, 7.7, 59.4, 29.7), Sn("Potato chips", 536, 7, 53, 34.6),
  Sn("Popcorn", 387, 13, 78, 4.5), Sn("Ice cream", 207, 3.5, 23.6, 11), Sn("Cookies", 480, 5, 64, 24),
  Sn("Protein bar (100 g)", 350, 33, 35, 10), Sn("Pretzels", 380, 10, 80, 3), Sn("Gummy candy", 343, 6.9, 77, 0.2),
  // drinks (per 100 ml)
  Dr("Orange juice", 45, 0.7, 10.4, 0.2), Dr("Apple juice", 46, 0.1, 11.3, 0.1), Dr("Cola", 42, 0, 10.6, 0),
  Dr("Cola zero", 0.4, 0, 0, 0), Dr("Energy drink", 45, 0, 11, 0), Dr("Iced tea", 30, 0, 7.5, 0),
  Dr("Coffee, black", 1, 0.1, 0, 0), Dr("Oat milk", 46, 1, 6.7, 1.5), Dr("Almond milk, unsweetened", 13, 0.4, 0.3, 1.1),
  Dr("Protein shake (ready)", 60, 10, 3, 1),
];

const ex = (name, kind, met) => ({ name, kind, met });
export const EXERCISES = [
  ex("Push-ups", "bodyweight", 8),
  ex("Pull-ups", "bodyweight", 8),
  ex("Dips", "bodyweight", 8),
  ex("Squats (bodyweight)", "bodyweight", 5),
  ex("Lunges", "bodyweight", 4),
  ex("Sit-ups", "bodyweight", 5),
  ex("Burpees", "bodyweight", 8),
  ex("Bench press", "weights", 5),
  ex("Squat", "weights", 6),
  ex("Deadlift", "weights", 6),
  ex("Overhead press", "weights", 5),
  ex("Barbell row", "weights", 5),
  ex("Lat pulldown", "weights", 4),
  ex("Leg press", "weights", 5),
  ex("Biceps curl", "weights", 3.5),
  ex("Running", "time", 9.8),
  ex("Walking", "time", 3.5),
  ex("Cycling", "time", 7.5),
  ex("Rowing", "time", 7),
  ex("Swimming", "time", 7),
  ex("Jump rope", "time", 11),
  ex("Plank", "time", 4),
];

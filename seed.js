// Starting foods, drinks and exercises for a new install. Everything can be edited or deleted.
import { drinkKcal100 } from "./calc.js";

const food = (name, unit, kcal, protein, carbs, fat) => ({ name, unit, kcal, protein, carbs, fat, abv: 0 });
const drink = (name, abv, carbs) => ({ name, unit: "ml", kcal: Math.round(drinkKcal100(abv, carbs)), protein: 0, carbs, fat: 0, abv });

export const FOODS = [
  food("Egg", "pc", 72, 6.3, 0.4, 4.8),
  food("Banana", "pc", 105, 1.3, 27, 0.4),
  food("Bread (slice)", "pc", 80, 3, 14, 1),
  food("Chicken breast, cooked", "g", 165, 31, 0, 3.6),
  food("Rice, cooked", "g", 130, 2.7, 28, 0.3),
  food("Oats", "g", 389, 16.9, 66, 6.9),
  food("Greek yogurt 2%", "g", 73, 9.9, 3.9, 2),
  food("Olive oil", "g", 884, 0, 0, 100),
  food("Milk 1.5%", "ml", 46, 3.4, 4.8, 1.5),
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

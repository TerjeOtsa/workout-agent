export type SeedExercise = {
  name: string;
  muscleGroup: string;
  movementPattern: string;
  equipment: string;
  isCompound: boolean;
};

export const COMMON_EXERCISES: SeedExercise[] = [
  // Squat and lower-body compounds
  { name: "Back Squat", muscleGroup: "legs", movementPattern: "squat", equipment: "barbell", isCompound: true },
  { name: "Front Squat", muscleGroup: "legs", movementPattern: "squat", equipment: "barbell", isCompound: true },
  { name: "Goblet Squat", muscleGroup: "legs", movementPattern: "squat", equipment: "dumbbells", isCompound: true },
  { name: "Hack Squat", muscleGroup: "legs", movementPattern: "squat", equipment: "machine", isCompound: true },
  { name: "Leg Press", muscleGroup: "legs", movementPattern: "squat", equipment: "machine", isCompound: true },
  { name: "Bulgarian Split Squat", muscleGroup: "legs", movementPattern: "single_leg", equipment: "dumbbells", isCompound: true },
  { name: "Walking Lunge", muscleGroup: "legs", movementPattern: "single_leg", equipment: "dumbbells", isCompound: true },
  { name: "Step-Up", muscleGroup: "legs", movementPattern: "single_leg", equipment: "dumbbells", isCompound: true },

  // Hinge and posterior chain
  { name: "Romanian Deadlift", muscleGroup: "posterior_chain", movementPattern: "hinge", equipment: "barbell", isCompound: true },
  { name: "Conventional Deadlift", muscleGroup: "posterior_chain", movementPattern: "hinge", equipment: "barbell", isCompound: true },
  { name: "Trap Bar Deadlift", muscleGroup: "posterior_chain", movementPattern: "hinge", equipment: "barbell", isCompound: true },
  { name: "Good Morning", muscleGroup: "posterior_chain", movementPattern: "hinge", equipment: "barbell", isCompound: true },
  { name: "Barbell Hip Thrust", muscleGroup: "glutes", movementPattern: "hip_extension", equipment: "barbell", isCompound: true },
  { name: "Glute Bridge", muscleGroup: "glutes", movementPattern: "hip_extension", equipment: "bodyweight", isCompound: false },
  { name: "Back Extension", muscleGroup: "posterior_chain", movementPattern: "hip_extension", equipment: "bodyweight", isCompound: false },
  { name: "Cable Pull-Through", muscleGroup: "posterior_chain", movementPattern: "hip_extension", equipment: "cable", isCompound: false },

  // Knee flexion and extension
  { name: "Leg Extension", muscleGroup: "legs", movementPattern: "knee_extension", equipment: "machine", isCompound: false },
  { name: "Leg Curl", muscleGroup: "hamstrings", movementPattern: "knee_flexion", equipment: "machine", isCompound: false },
  { name: "Seated Leg Curl", muscleGroup: "hamstrings", movementPattern: "knee_flexion", equipment: "machine", isCompound: false },
  { name: "Nordic Hamstring Curl", muscleGroup: "hamstrings", movementPattern: "knee_flexion", equipment: "bodyweight", isCompound: false },
  { name: "Standing Calf Raise", muscleGroup: "calves", movementPattern: "isometric", equipment: "machine", isCompound: false },
  { name: "Seated Calf Raise", muscleGroup: "calves", movementPattern: "isometric", equipment: "machine", isCompound: false },

  // Horizontal and incline push
  { name: "Bench Press", muscleGroup: "chest", movementPattern: "horizontal_push", equipment: "barbell", isCompound: true },
  { name: "Incline Bench Press", muscleGroup: "chest", movementPattern: "incline_push", equipment: "barbell", isCompound: true },
  { name: "Dumbbell Bench Press", muscleGroup: "chest", movementPattern: "horizontal_push", equipment: "dumbbells", isCompound: true },
  { name: "Incline Dumbbell Press", muscleGroup: "chest", movementPattern: "incline_push", equipment: "dumbbells", isCompound: true },
  { name: "Push-Up", muscleGroup: "chest", movementPattern: "horizontal_push", equipment: "bodyweight", isCompound: true },
  { name: "Weighted Push-Up", muscleGroup: "chest", movementPattern: "horizontal_push", equipment: "bodyweight", isCompound: true },
  { name: "Cable Fly", muscleGroup: "chest", movementPattern: "horizontal_push", equipment: "cable", isCompound: false },
  { name: "Pec Deck Fly", muscleGroup: "chest", movementPattern: "horizontal_push", equipment: "machine", isCompound: false },

  // Vertical push and shoulder work
  { name: "Overhead Press", muscleGroup: "shoulders", movementPattern: "vertical_push", equipment: "barbell", isCompound: true },
  { name: "Dumbbell Shoulder Press", muscleGroup: "shoulders", movementPattern: "vertical_push", equipment: "dumbbells", isCompound: true },
  { name: "Arnold Press", muscleGroup: "shoulders", movementPattern: "vertical_push", equipment: "dumbbells", isCompound: true },
  { name: "Landmine Press", muscleGroup: "shoulders", movementPattern: "vertical_push", equipment: "barbell", isCompound: true },
  { name: "Dips", muscleGroup: "triceps", movementPattern: "vertical_push", equipment: "bodyweight", isCompound: true },
  { name: "Dumbbell Lateral Raise", muscleGroup: "shoulders", movementPattern: "abduction", equipment: "dumbbells", isCompound: false },
  { name: "Cable Lateral Raise", muscleGroup: "shoulders", movementPattern: "abduction", equipment: "cable", isCompound: false },
  { name: "Rear Delt Fly", muscleGroup: "shoulders", movementPattern: "abduction", equipment: "dumbbells", isCompound: false },

  // Pulling compounds and accessories
  { name: "Pull-Up", muscleGroup: "back", movementPattern: "vertical_pull", equipment: "bodyweight", isCompound: true },
  { name: "Chin-Up", muscleGroup: "back", movementPattern: "vertical_pull", equipment: "bodyweight", isCompound: true },
  {
    name: "Band-Assisted Pull-Up",
    muscleGroup: "back",
    movementPattern: "vertical_pull",
    equipment: "resistance bands",
    isCompound: true,
  },
  {
    name: "Band-Assisted Chin-Up",
    muscleGroup: "back",
    movementPattern: "vertical_pull",
    equipment: "resistance bands",
    isCompound: true,
  },
  { name: "Lat Pulldown", muscleGroup: "back", movementPattern: "vertical_pull", equipment: "machine", isCompound: true },
  { name: "Straight-Arm Pulldown", muscleGroup: "back", movementPattern: "vertical_pull", equipment: "cable", isCompound: false },
  { name: "Barbell Row", muscleGroup: "back", movementPattern: "horizontal_pull", equipment: "barbell", isCompound: true },
  { name: "One-Arm Dumbbell Row", muscleGroup: "back", movementPattern: "horizontal_pull", equipment: "dumbbells", isCompound: true },
  { name: "Chest-Supported Row", muscleGroup: "back", movementPattern: "horizontal_pull", equipment: "dumbbells", isCompound: true },
  { name: "Seated Cable Row", muscleGroup: "back", movementPattern: "horizontal_pull", equipment: "cable", isCompound: true },
  { name: "Face Pull", muscleGroup: "shoulders", movementPattern: "horizontal_pull", equipment: "cable", isCompound: false },

  // Arm isolation
  { name: "Barbell Curl", muscleGroup: "biceps", movementPattern: "elbow_flexion", equipment: "barbell", isCompound: false },
  { name: "Dumbbell Curl", muscleGroup: "biceps", movementPattern: "elbow_flexion", equipment: "dumbbells", isCompound: false },
  { name: "Hammer Curl", muscleGroup: "biceps", movementPattern: "elbow_flexion", equipment: "dumbbells", isCompound: false },
  { name: "Preacher Curl", muscleGroup: "biceps", movementPattern: "elbow_flexion", equipment: "machine", isCompound: false },
  { name: "Triceps Pushdown", muscleGroup: "triceps", movementPattern: "elbow_extension", equipment: "cable", isCompound: false },
  { name: "Overhead Triceps Extension", muscleGroup: "triceps", movementPattern: "elbow_extension", equipment: "dumbbells", isCompound: false },
  { name: "Skull Crusher", muscleGroup: "triceps", movementPattern: "elbow_extension", equipment: "barbell", isCompound: false },

  // Core and trunk stability
  { name: "Plank", muscleGroup: "core", movementPattern: "isometric", equipment: "bodyweight", isCompound: false },
  { name: "Side Plank", muscleGroup: "core", movementPattern: "isometric", equipment: "bodyweight", isCompound: false },
  { name: "Dead Bug", muscleGroup: "core", movementPattern: "isometric", equipment: "bodyweight", isCompound: false },
  { name: "Pallof Press", muscleGroup: "core", movementPattern: "isometric", equipment: "cable", isCompound: false },
  { name: "Hanging Knee Raise", muscleGroup: "core", movementPattern: "isometric", equipment: "bodyweight", isCompound: false },
  { name: "Ab Wheel Rollout", muscleGroup: "core", movementPattern: "isometric", equipment: "bodyweight", isCompound: false },
  { name: "Farmer Carry", muscleGroup: "core", movementPattern: "isometric", equipment: "dumbbells", isCompound: true },

  // Home-gym and band-friendly additions
  { name: "Resistance Band Row", muscleGroup: "back", movementPattern: "horizontal_pull", equipment: "resistance bands", isCompound: false },
  { name: "Resistance Band Chest Press", muscleGroup: "chest", movementPattern: "horizontal_push", equipment: "resistance bands", isCompound: false },
  { name: "Resistance Band Pull-Apart", muscleGroup: "shoulders", movementPattern: "horizontal_pull", equipment: "resistance bands", isCompound: false },
  { name: "Kettlebell Swing", muscleGroup: "posterior_chain", movementPattern: "hinge", equipment: "kettlebells", isCompound: true },
  { name: "Kettlebell Romanian Deadlift", muscleGroup: "posterior_chain", movementPattern: "hinge", equipment: "kettlebells", isCompound: true },
  { name: "Kettlebell Goblet Squat", muscleGroup: "legs", movementPattern: "squat", equipment: "kettlebells", isCompound: true },
];

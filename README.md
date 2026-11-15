# ScanTrack

A free, open-data nutrition tracker for iOS built with React Native and Expo. Scan barcodes to log macros and micros, search the USDA database, snap a photo for AI-powered food recognition, and track your progress with an AI nutrition coach.

## Problem

Most nutrition tracking apps are either paid, locked behind subscriptions, or rely on proprietary food databases that are incomplete or inaccurate. Users who want to track their diet have to choose between paying monthly fees or using free apps with limited functionality and intrusive ads. On top of that, manually entering nutrition data is tedious and error-prone, which leads people to give up on tracking altogether.

## Solution

ScanTrack removes these barriers by combining open food databases (Open Food Facts and USDA FoodData Central) with AI-powered tools to make food logging fast and free. Users can scan a barcode, search by name, or simply take a photo of their meal to log it. An AI nutrition coach provides personalized guidance based on the user's actual diary, goals, and Apple Health data, making it feel less like data entry and more like having a knowledgeable assistant. All data stays on-device in a local SQLite database, so there are no accounts, no cloud storage, and no privacy concerns.

## Features

- **Barcode Scanning**: Scan any packaged food to pull nutrition data from Open Food Facts. If a product is missing, create it and contribute it back to the shared database.
- **USDA Food Search**: Search the USDA FoodData Central database for generic and branded foods.
- **AI Food Photo Analysis**: Take a photo of your meal and get calorie/macro estimates powered by Google Gemini.
- **AI Nutrition Coach**: Chat with an AI coach that knows your daily diary, goals, and health data to give personalized advice. Powered by Groq.
- **Food Diary**: Log breakfast, lunch, dinner, and snacks. View daily totals with a calories remaining equation that factors in exercise.
- **Meal Creation**: Save frequently eaten food combinations as reusable meals for quick logging.
- **Detailed Nutrients**: View a full nutrition label breakdown (20+ micronutrients) for your daily intake.
- **Apple Health Integration**: Reads steps, active calories, resting energy, sleep, exercise minutes, heart rate, and blood pressure from HealthKit.
- **Dashboard**: At-a-glance view of daily calories, macros, steps, exercise, and a weight trend chart.
- **Custom Goals**: Set calorie and macro targets with TDEE calculation based on your profile (age, height, weight, activity level).
- **Create Custom Foods**: Manually enter nutrition info or scan a nutrition label photo to auto-fill fields.

## Tech Stack

- **Framework:** React Native + Expo SDK 57
- **Navigation:** Expo Router v4 (file-based)
- **Database:** expo-sqlite (local, on-device)
- **Language:** TypeScript
- **APIs:** Open Food Facts, USDA FoodData Central, Groq (AI chat), Google Gemini (photo analysis)
- **Health:** @kingstinct/react-native-healthkit

## Getting Started

### Prerequisites

- Node.js 18+
- Xcode (for iOS builds)
- An Apple developer account (for HealthKit on physical devices)

### Installation

```bash
git clone <repo-url>
cd fitApp
npm install
```

### Environment Variables

Create a `.env` file in the project root:

```
EXPO_PUBLIC_USDA_API_KEY=your_usda_api_key
EXPO_PUBLIC_GROQ_API_KEY=your_groq_api_key
EXPO_PUBLIC_GEMINI_API_KEY=your_gemini_api_key
```

- **USDA API Key**: Free at https://fdc.nal.usda.gov/api-key-signup
- **Groq API Key**: Free at https://console.groq.com
- **Gemini API Key**: Free at https://aistudio.google.com/apikey

### Running

```bash
npx expo prebuild        # Generate native projects
npx expo run:ios         # Build and run on iOS simulator
```

Or for a physical device:

```bash
npx expo run:ios --device
```

## Project Structure

```
app/
  (tabs)/
    index.tsx            # Dashboard
    diary/               # Food diary + nested screens (add-food, scan, food-detail, etc.)
    coach.tsx            # AI nutrition coach
    nutrients.tsx        # Daily nutrient breakdown
    health.tsx           # Apple Health metrics
    settings.tsx         # Profile, goals, macro targets
src/
  api/                   # USDA, Groq, Open Food Facts API clients
  components/            # Reusable UI components
  constants/             # Colors, theme
  context/               # React context providers
  database/              # SQLite schema and setup
  services/              # HealthKit integration
  types/                 # TypeScript type definitions
```

## Licenses

### Application Code
Copyright (c) 2026 ScanTrack App. Licensed under the MIT License: see LICENSE.

### Food Data: Open Food Facts 
Product and nutrition data is sourced from [Open Food Facts](https://openfoodfacts.org),
licensed under the [Open Database License v1.0](https://opendatacommons.org/licenses/odbl/1-0/).

Open Food Facts data is (c) Open Food Facts contributors and made available under the ODbL.
This project uses the data via the Open Food Facts API and contributes user-created products
back to the database. The application code is licensed separately and independently of the data.

import type { ScenarioPresentation } from '@/types/presentation';
export type { ScenarioPresentation } from '@/types/presentation';

export const presentation: ScenarioPresentation = {
  "id": "restaurant-ordering",
  "name": "Takeout & Delivery Ordering",
  "purpose": "Order pizza for dine-in, pickup, or delivery, or book a table.",
  "summary": "Order pizza for dine-in, pickup, or delivery, or book a table.",
  "featuresHeading": "In this conversation",
  "features": [
    {
      "icon": "utensils",
      "title": "Sample menu"
    },
    {
      "icon": "truck",
      "title": "Pickup or delivery"
    },
    {
      "icon": "calendarCheck",
      "title": "Table reservations"
    }
  ],
  "builtWith": [
    "Agora Conversational AI",
    "Agents SDK",
    "Next.js"
  ],
  "startLabel": "Talk to the order desk",
  "boundaryShort": "Demo restaurant with simulated orders, bookings, and routes.",
  "outcomes": [
    {
      "id": "helpful",
      "label": "The conversation helped"
    },
    {
      "id": "needs-guidance",
      "label": "I need more guidance"
    }
  ],
  "developer": {
    "runCommand": "pnpm install --frozen-lockfile\npnpm run doctor\npnpm run dev",
    "assistantPrompt": "Help me run the local Takeout & Delivery Ordering demo from this repository. Read README.md and RECIPE.md. Use Node.js 24 and pnpm 9.15.9. Help me configure my own Agora project in .env.local, keeping the App Certificate server-side. Run the documented local verification. For the voice check, try this request and then correct one detail: I'd like a large Garden Pizza delivered to Copley Square. Report which checks ran.",
    "docsUrl": "https://docs.agora.io/en/ai/build/build-server-client",
    "sdkUrl": "https://github.com/AgoraIO/agora-agents-ts",
    "consoleUrl": "https://console.agora.io/",
    "cliUrl": "https://github.com/AgoraIO/cli",
    "extensionPoints": [
      {
        "title": "Change the conversation",
        "path": "lib/agent-config.ts"
      },
      {
        "title": "Choose models and voice",
        "path": "lib/runtime-profile.ts"
      },
      {
        "title": "Adapt scenario UI copy",
        "path": "lib/presentation.ts"
      }
    ],
    "createCommand": "npx agora-restaurant-ordering-demo@latest my-app\ncd my-app",
    "testRequest": "I'd like a large Garden Pizza delivered to Copley Square."
  }
};

export function getScenarioPresentation(): ScenarioPresentation { return presentation; }

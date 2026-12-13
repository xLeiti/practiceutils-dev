# PracticeUtils - Development

This project contains the development environment and compilation pipeline for PracticeUtils.

All development happens inside Visual Studio Code - no need for Hammer. We develop in TypeScript, compile that to JavaScript, then compile that to ValveJavaScript using the `resourcecompiler.exe` provided by Valve. 

## Installation

1. Drop the project files inside `Counter-Strike Global Offensive\content\csgo\cfg\practiceutils`. 
   *(You can find this directory by opening the CS2 properties in Steam).*

   <img width="836" height="597" alt="Screenshot 2026-11-15 195652" src="https://github.com/user-attachments/assets/7cfa5381-5cc1-4bf8-b85c-d80ca797b61e" />
2. Open the entire `practiceutils` folder in Visual Studio Code.
3. Install the recommended VS Code extensions:
   - `local-cs2-tools.cs2-panorama-css-validator`  -  Adds completion suggestions and valdation to cs2's custom panorama css properties.
   - `mario-morales-ortega.cs2-cfg-syntax`  -  Adds syntax highlighting to cs2's `.cfg`-files.
   - `condor304.task-buttons`  -  Adds an dedicated **Compile** button to run the build-task.
4. Install the [**PracticeUtils**](https://github.com/xLeiti/PracticeUtils) config package at `Counter-Strike Global Offensive\game\csgo\cfg\practiceutils` if not done alreardy.

## Compilation

Use the **Compile** button in the bottom left corner of VS Code to compile the script.

<img width="410" height="131" alt="Screenshot 2026-11-15 201722" src="https://github.com/user-attachments/assets/28e1c447-5de6-4539-898c-681681de0bef" />

The compilation pipeline is:

| Source | Intermediate | Output |
| --- | --- | --- |
| `practiceutils.ts` | `practiceutils.js` | `practiceutils.vjs_c` |
| `practiceutils.xml` | — | `practiceutils.vxml_c` |
| `practiceutils.css` | — | `practiceutils.vcss_c` |
| `<sound>.mp3` | — | `<sound>.vsnd_c` |

The `resourcecompiler.exe` automatically mirrows the compiled files from the `content` directory into the `game` directory:

`Counter-Strike Global Offensive\content\csgo\cfg\practiceutils` 🡆 `Counter-Strike Global Offensive\game\csgo\cfg\practiceutils`

## Important Note

After every recompile, you have to relaunch the game for the changes to take effect. Valve caches the script files when they are initially loaded.

## Useful Tools and Links

Inspect game files and find models to use with https://github.com/ValveResourceFormat/ValveResourceFormat.

Voicelines in PracticeUtils were generated with https://voice-generator.com/.

Useful documentation can be found at https://www.source2.wiki/Basics/installS2Sdk?game=cs2 and https://developer.valvesoftware.com/wiki/Main_Page.

Beginner tutorials for cs_script: https://www.youtube.com/watch?v=EvY--qdS69o&list=PL6l5sUxEiOGnxkVledCwAjZc8hAJZd7m8&index=14


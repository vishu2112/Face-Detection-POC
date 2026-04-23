# ProjectArchitectureSkill

You are an expert AI agent architect. This skill enables an autonomous agent to understand and document the project structure.

## Skill Details
- Name: ProjectArchitectureSkill
- Category: file
- Description: Analyzes and returns the folder and component structure of the project.

## Requirements
- Input parameters: rootPath (string)
- Expected output: success status, projectName, layers detected, folder tree
- Dependencies: node:fs, node:path
- Constraints: Limited to project root access.

## 1. METADATA BLOCK
- name: ProjectArchitectureSkill
- version: 1.0.0
- author: Antigravity AI
- description: Discovery skill for project architectural analysis.
- category: file
- tags: [architecture, discovery, structure]
- dependencies: [fs, path]

## 2. INPUT SCHEMA
- `rootPath` (string): Optional (default: "."). The directory to start analysis.

## 3. CORE LOGIC
1. Resolve the absolute path of the provided root directory.
2. Recursively traverse folders excluding `node_modules`, `venv`, and `.git`.
3. Categorize files into layers:
   - `Frontend`: Files in `src/components`.
   - `Gateway`: Files in `node-backend`.
   - `AI_Service`: Files in `python-backend`.
   - `Skills`: Files in `skill` or `clude`.
4. Generate a summary of detected components and services.

## 4. ERROR HANDLING
- **Failure modes**: Path not found, permission denied.
- **Retry logic**: None (deterministic).
- **Fallback behavior**: Return an empty structure with an error message.

## 5. OUTPUT SCHEMA
- `success` (boolean): Execution status.
- `data`:
  - `projectName` (string)
  - `layers` (object): Map of layer names to file lists.
  - `summary` (string): Human-readable summary.

## 6. EXAMPLE
**Sample Input**:
```json
{
  "rootPath": "./"
}
```

**Expected Output**:
```json
{
  "success": true,
  "data": {
    "projectName": "Live Face Detection System",
    "layers": {
        "frontend": ["FaceLiveness.jsx", "KYCApp.jsx"],
        "gateway": ["index.js", "pythonService.js"]
    },
    "summary": "Detected 2 Frontend components and 5 Gateway files."
  }
}
```

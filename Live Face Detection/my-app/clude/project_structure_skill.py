import os
import json
import logging
from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field

# ==========================================
# 1. METADATA BLOCK
# ==========================================
METADATA = {
    "name": "ProjectArchitectureSkill",
    "version": "1.0.0",
    "author": "Antigravity AI",
    "description": "Analyzes the project folder structure and identifies key architectural components (Frontend, Gateway, AI Service).",
    "category": "file",
    "tags": ["architecture", "structure", "documentation", "discovery"],
    "dependencies": ["pydantic"]
}

# ==========================================
# 2. INPUT SCHEMA
# ==========================================
class ArchitectureAnalysisInput(BaseModel):
    root_path: str = Field(default=".", description="The root directory of the project to analyze")
    include_components: bool = Field(default=True, description="Whether to list React components specifically")
    include_services: bool = Field(default=True, description="Whether to list backend services specifically")

# ==========================================
# 5. OUTPUT SCHEMA
# ==========================================
class FolderNode(BaseModel):
    name: str
    type: str  # 'directory' or 'file'
    children: Optional[List['FolderNode']] = None

class ArchitectureAnalysisOutput(BaseModel):
    success: bool
    project_name: str
    structure_summary: Dict[str, List[str]] = Field(..., description="Summary of layers (Frontend, Backend, AI)")
    folder_tree: Optional[FolderNode] = None
    components_found: List[str]
    services_found: List[str]
    error: Optional[str] = None

# ==========================================
# 3. CORE LOGIC
# ==========================================
class ProjectArchitectureSkill:
    def __init__(self):
        logging.basicConfig(level=logging.INFO)
        self.logger = logging.getLogger("ProjectArchitectureSkill")

    def _get_folder_tree(self, path: str, depth: int = 2) -> FolderNode:
        """Recursively builds a folder tree up to a certain depth."""
        name = os.path.basename(os.path.abspath(path))
        if os.path.isfile(path):
            return FolderNode(name=name, type="file")
        
        node = FolderNode(name=name, type="directory", children=[])
        if depth > 0:
            try:
                for entry in os.listdir(path):
                    if entry.startswith((".", "node_modules", "__pycache__", "venv")):
                        continue
                    child_path = os.path.join(path, entry)
                    node.children.append(self._get_folder_tree(child_path, depth - 1))
            except PermissionError:
                pass
        return node

    async def execute(self, params: Dict[str, Any]) -> ArchitectureAnalysisOutput:
        """
        Analyzes the project structure and identifies key components.
        """
        try:
            input_data = ArchitectureAnalysisInput(**params)
            root = input_data.root_path
            
            # 1. Identify Layers
            layers = {
                "Frontend": [],
                "Gateway": [],
                "AI_Service": [],
                "Skills": []
            }
            
            components = []
            services = []
            
            # Walk through directories to find components and services
            for dirpath, dirnames, filenames in os.walk(root):
                # Skip heavy or hidden folders
                if any(x in dirpath for x in [".git", "node_modules", "venv", "__pycache__"]):
                    continue
                
                # Identify Frontend Components
                if "src\\components" in dirpath or "src/components" in dirpath:
                    for f in filenames:
                        if f.endswith((".jsx", ".tsx", ".js")):
                            components.append(f)
                            layers["Frontend"].append(os.path.join(dirpath, f))
                
                # Identify Backend Services
                if "node-backend\\services" in dirpath or "node-backend/services" in dirpath:
                    for f in filenames:
                        services.append(f"Node: {f}")
                        layers["Gateway"].append(os.path.join(dirpath, f))
                
                if "python-backend\\services" in dirpath or "python-backend/services" in dirpath:
                    for f in filenames:
                        services.append(f"Python: {f}")
                        layers["AI_Service"].append(os.path.join(dirpath, f))
                
                # Identify Skills
                if "clude" in dirpath:
                    for f in filenames:
                        if f.endswith(".py"):
                            layers["Skills"].append(os.path.join(dirpath, f))

            # 2. Build Folder Tree (Simplified)
            tree = self._get_folder_tree(root, depth=2)

            return ArchitectureAnalysisOutput(
                success=True,
                project_name="Live Face Detection & KYC App",
                structure_summary={k: [os.path.basename(p) for p in v] for k, v in layers.items()},
                folder_tree=tree,
                components_found=components,
                services_found=services
            )

        # ==========================================
        # 4. ERROR HANDLING
        # ==========================================
        except Exception as e:
            self.logger.error(f"Analysis failed: {e}")
            return ArchitectureAnalysisOutput(
                success=False,
                project_name="Unknown",
                structure_summary={},
                folder_tree=None,
                components_found=[],
                services_found=[],
                error=str(e)
            )

# ==========================================
# 6. EXAMPLE
# ==========================================
if __name__ == "__main__":
    import asyncio

    async def run_example():
        skill = ProjectArchitectureSkill()
        result = await skill.execute({"root_path": "."})
        
        print("--- Project Architecture Analysis ---")
        print(f"Project: {result.project_name}")
        print("\nLayers Detected:")
        for layer, items in result.structure_summary.items():
            print(f"  {layer}: {', '.join(items[:5])}{'...' if len(items)>5 else ''}")
        
        print("\nKey Components:")
        print(f"  {', '.join(result.components_found)}")

    # asyncio.run(run_example())
    print("Architecture Skill file created.")

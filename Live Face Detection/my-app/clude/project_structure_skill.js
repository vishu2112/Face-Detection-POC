/**
 * Project Architecture Skill for Autonomous Agent
 * Author: Antigravity AI
 * Version: 1.0.0
 * Description: Analyzes project folder structure and identifies key architectural layers.
 */

const fs = require('fs');
const path = require('path');

// ==========================================
// 1. METADATA BLOCK
// ==========================================
const METADATA = {
    name: "ProjectArchitectureSkill",
    version: "1.0.0",
    author: "Antigravity AI",
    description: "Analyzes the project structure to identify Frontend components and Backend services.",
    category: "file",
    tags: ["architecture", "discovery", "javascript", "structure"],
    dependencies: []
};

// ==========================================
// 3. CORE LOGIC
// ==========================================
class ProjectArchitectureSkill {
    /**
     * Executes the structure analysis.
     * @param {Object} params 
     * @param {string} params.rootPath - The root path to start analysis from
     */
    async execute(params = { rootPath: '.' }) {
        const root = path.resolve(params.rootPath || '.');
        
        try {
            const results = {
                projectName: "Live Face Detection System",
                layers: {
                    frontend: this._findFiles(path.join(root, 'src', 'components'), ['.jsx', '.js']),
                    gateway: this._findFiles(path.join(root, 'node-backend'), ['.js']),
                    aiService: this._findFiles(path.join(root, 'python-backend'), ['.py']),
                    skills: this._findFiles(path.join(root, 'clude'), ['.js', '.py'])
                },
                summary: ""
            };

            results.summary = `Detected ${results.layers.frontend.length} Frontend components, ` +
                             `${results.layers.gateway.length} Gateway files, and ` +
                             `${results.layers.aiService.length} AI Service files.`;

            return {
                success: true,
                data: results
            };

        } catch (error) {
            return {
                success: false,
                error: error.message
            };
        }
    }

    _findFiles(dir, extensions) {
        let results = [];
        if (!fs.existsSync(dir)) return [];

        const list = fs.readdirSync(dir);
        list.forEach(file => {
            const fullPath = path.join(dir, file);
            const stat = fs.statSync(fullPath);
            if (stat && stat.isDirectory()) {
                if (!['node_modules', 'venv', '.git', '__pycache__'].includes(file)) {
                    results = results.concat(this._findFiles(fullPath, extensions));
                }
            } else {
                if (extensions.includes(path.extname(file))) {
                    results.push(file);
                }
            }
        });
        return results;
    }
}

// ==========================================
// 6. EXAMPLE
// ==========================================
/*
const skill = new ProjectArchitectureSkill();
skill.execute({ rootPath: './' }).then(res => console.log(JSON.stringify(res, null, 2)));
*/

module.exports = { ProjectArchitectureSkill, METADATA };

class PaperManager {
    constructor() {
        this.papers = this.loadPapers();
        this.apiKey = this.loadApiKey();
        this.modelId = this.loadModelId();
        this.initEventListeners();
        this.renderPapers();
        this.initApiKeyDisplay();
        this.initModelIdDisplay();
    }

    // 初始化事件监听
    initEventListeners() {
        // API-Key管理
        document.getElementById('saveApiKey').addEventListener('click', () => this.saveSettings());
        
        // 文献收集
        document.getElementById('searchPapers').addEventListener('click', () => this.searchPapers());
        
        // 筛选功能
        document.getElementById('applyFilter').addEventListener('click', () => this.applyFilters());
        document.getElementById('clearFilter').addEventListener('click', () => this.clearFilters());
        
        // 列表操作
        document.getElementById('exportPapers').addEventListener('click', () => this.exportPapers());
        document.getElementById('clearAllPapers').addEventListener('click', () => this.clearAllPapers());
    }

    // 初始化API-Key显示
    initApiKeyDisplay() {
        if (this.apiKey) {
            const maskedKey = this.apiKey.substring(0, 8) + '...' + this.apiKey.substring(this.apiKey.length - 4);
            document.getElementById('apiKey').placeholder = `已保存: ${maskedKey}`;
        }
    }

    // 初始化模型ID显示
    initModelIdDisplay() {
        if (this.modelId) {
            document.getElementById('modelId').placeholder = `已保存: ${this.modelId}`;
            document.getElementById('modelId').value = '';
        }
    }

    // 加载API-Key
    loadApiKey() {
        return localStorage.getItem('paperManager_apiKey') || '';
    }

    // 加载模型ID
    loadModelId() {
        return localStorage.getItem('paperManager_modelId') || 'qwen-max';
    }

    // 保存设置（API-Key和模型ID）
    saveSettings() {
        const apiKeyInput = document.getElementById('apiKey').value.trim();
        const modelIdInput = document.getElementById('modelId').value;

        if (apiKeyInput) {
            this.apiKey = apiKeyInput;
            localStorage.setItem('paperManager_apiKey', apiKeyInput);
            document.getElementById('apiKey').value = '';
        }

        if (modelIdInput) {
            this.modelId = modelIdInput;
            localStorage.setItem('paperManager_modelId', modelIdInput);
        }

        this.initApiKeyDisplay();
        this.initModelIdDisplay();
        this.showNotification('设置已保存到本地', 'success');
    }

    // 加载文献数据
    loadPapers() {
        const saved = localStorage.getItem('paperManager_papers');
        return saved ? JSON.parse(saved) : [];
    }

    // 保存文献数据
    savePapers() {
        localStorage.setItem('paperManager_papers', JSON.stringify(this.papers));
    }

    // 显示通知
    showNotification(message, type = 'success') {
        const notification = document.getElementById('notification');
        notification.textContent = message;
        notification.className = `notification ${type}`;
        
        setTimeout(() => {
            notification.classList.add('hidden');
        }, 3000);
    }

    // 显示/隐藏加载遮罩
    showLoading(text = '正在收集文献，请稍候...') {
        document.getElementById('loadingText').textContent = text;
        document.getElementById('loadingOverlay').classList.remove('hidden');
    }

    hideLoading() {
        document.getElementById('loadingOverlay').classList.add('hidden');
    }

    // 调用百炼API收集文献
    async searchPapers() {
        const keywords = document.getElementById('keywords').value.trim();
        const year = document.getElementById('year').value;
        const ccfLevel = document.getElementById('ccfLevel').value;
        const conference = document.getElementById('conference').value.trim();
        
        let paperCount = parseInt(document.getElementById('paperCount').value);
        if (isNaN(paperCount) || paperCount < 1) {
            paperCount = 5;
        } else if (paperCount > 50) {
            paperCount = 50;
        }

        if (!keywords) {
            this.showNotification('请输入研究方向或关键词', 'warning');
            return;
        }

        if (!this.apiKey) {
            this.showNotification('请先保存API-Key', 'warning');
            return;
        }

        if (!this.modelId) {
            this.showNotification('请先保存模型ID', 'warning');
            return;
        }

        this.showLoading('正在通过AI收集相关文献，请稍候...');

        try {
            const papers = await this.callBailianAPI(keywords, year, ccfLevel, conference, paperCount);
            
            if (papers && papers.length > 0) {
                const newCount = this.addNewPapers(papers);
                this.renderPapers();
                this.showNotification(`成功收集 ${newCount} 篇新文献`, 'success');
            } else {
                this.showNotification('未找到相关文献', 'warning');
            }
        } catch (error) {
            console.error('搜索文献出错:', error);
            this.showNotification('收集文献失败: ' + error.message, 'error');
        } finally {
            this.hideLoading();
        }
    }

    // 调用百炼API
    async callBailianAPI(keywords, year, ccfLevel, conference, paperCount) {
        const prompt = this.buildPrompt(keywords, year, ccfLevel, conference, paperCount);

        try {
            const response = await fetch('https://dashscope.aliyuncs.com/api/v1/services/aigc/text-generation/generation', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.apiKey}`
                },
                body: JSON.stringify({
                    model: this.modelId,
                    input: {
                        messages: [
                            {
                                role: 'system',
                                content: '你是一位专业的学术文献助手，擅长检索和整理计算机科学领域的顶级会议和期刊论文。请根据用户的需求，提供准确、详细的文献信息。'
                            },
                            {
                                role: 'user',
                                content: prompt
                            }
                        ]
                    },
                    parameters: {
                        result_format: 'message'
                    }
                })
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`API调用失败: ${response.status} - ${errorText}`);
            }

            const data = await response.json();
            const content = data.output.choices[0].message.content;
            
            return this.parseAIResponse(content);
        } catch (error) {
            console.error('API调用错误:', error);
            throw error;
        }
    }

    // 构建提示词
    buildPrompt(keywords, year, ccfLevel, conference, paperCount) {
        let prompt = `请帮我查找关于"${keywords}"的学术文献。

【重要要求】
1. 必须严格遵守筛选条件，特别是年份限制！
2. 提供 ${paperCount} 篇最相关的文献
3. 每篇文献需要包含以下信息：
   - 中文标题（如果没有，请翻译英文标题）
   - 英文标题
   - 作者列表
   - 发表年份
   - 发表的会议或期刊名称
   - CCF等级（A/B/C，如不确定请标记为N/A）
   - 关键词标签（3-5个）
   - 简短摘要（100-200字）
   - DOI或论文链接（如果有）

【严格筛选条件 - 必须遵守】`;

        if (year !== 'all') {
            if (year === '2020') {
                prompt += `\n⚠️ 【年份强制限制】：只查找2020年及之前发表的文献，绝对不能包含2021年及之后的文献！`;
            } else {
                prompt += `\n⚠️ 【年份强制限制】：只查找${year}年发表的文献，绝对不能包含其他年份的文献！`;
            }
        }

        if (ccfLevel !== 'all') {
            prompt += `\n⚠️ 【CCF等级限制】：只查找CCF-${ccfLevel}类的会议或期刊文献`;
        }

        if (conference) {
            prompt += `\n⚠️ 【会议/期刊限制】：只查找在${conference}发表的文献`;
        }

        prompt += `

【返回格式要求】
请以JSON数组格式返回结果，格式如下：
[
  {
    "titleCn": "中文标题",
    "titleEn": "英文标题",
    "authors": ["作者1", "作者2"],
    "year": 2024,
    "conference": "会议/期刊名称",
    "ccfLevel": "A",
    "tags": ["关键词1", "关键词2", "关键词3"],
    "abstract": "摘要内容",
    "doi": "DOI或链接",
    "id": "唯一标识符，可用英文标题小写加连字符"
  }
]

【最终检查清单】
✅ 只返回有效的JSON，不要包含其他文字说明
✅ CCF等级严格使用"A"、"B"、"C"或"N/A"
✅ 年份使用数字格式
✅ 确保信息的准确性和相关性
${year !== 'all' ? '✅ 【关键！】所有文献必须严格符合指定的年份限制！' : ''}
✅ 如果找不到符合所有筛选条件的文献，返回空数组[]`;

        return prompt;
    }

    // 解析AI响应
    parseAIResponse(content) {
        try {
            let jsonStr = content;
            
            const jsonMatch = content.match(/\[[\s\S]*\]/);
            if (jsonMatch) {
                jsonStr = jsonMatch[0];
            }
            
            const papers = JSON.parse(jsonStr);
            
            return papers.map(paper => ({
                id: paper.id || this.generatePaperId(paper.titleEn),
                titleCn: paper.titleCn || paper.titleEn,
                titleEn: paper.titleEn || paper.titleCn,
                authors: Array.isArray(paper.authors) ? paper.authors : [],
                year: parseInt(paper.year) || new Date().getFullYear(),
                conference: paper.conference || '未知',
                ccfLevel: this.normalizeCCFLevel(paper.ccfLevel),
                tags: Array.isArray(paper.tags) ? paper.tags : [],
                abstract: paper.abstract || '',
                doi: paper.doi || '',
                addedAt: new Date().toISOString()
            }));
        } catch (error) {
            console.error('解析AI响应失败:', error);
            console.log('原始响应:', content);
            throw new Error('无法解析AI返回的数据格式');
        }
    }

    // 标准化CCF等级
    normalizeCCFLevel(level) {
        if (!level) return 'N/A';
        const upper = level.toUpperCase().trim();
        if (['A', 'B', 'C'].includes(upper)) return upper;
        return 'N/A';
    }

    // 生成文献ID
    generatePaperId(title) {
        return title.toLowerCase()
            .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .substring(0, 100);
    }

    // 添加新文献（去重）
    addNewPapers(newPapers) {
        let count = 0;
        newPapers.forEach(paper => {
            const exists = this.papers.some(p => 
                p.titleEn.toLowerCase() === paper.titleEn.toLowerCase() ||
                p.id === paper.id
            );
            if (!exists) {
                this.papers.push(paper);
                count++;
            }
        });
        this.savePapers();
        return count;
    }

    // 渲染文献列表
    renderPapers(papersToRender = null) {
        const papers = papersToRender || this.papers;
        const paperList = document.getElementById('paperList');
        const countElement = document.getElementById('paperCount');
        
        countElement.textContent = papers.length;
        
        if (papers.length === 0) {
            paperList.innerHTML = `
                <div class="empty-state">
                    <p>暂无文献，请先使用收集功能添加文献</p>
                </div>
            `;
            return;
        }

        const sortedPapers = [...papers].sort((a, b) => b.year - a.year);

        paperList.innerHTML = sortedPapers.map(paper => this.renderPaperCard(paper)).join('');
        
        this.bindCardEvents();
    }

    // 渲染单个文献卡片
    renderPaperCard(paper) {
        const ccfClass = paper.ccfLevel === 'A' ? 'ccf-a' : 
                         paper.ccfLevel === 'B' ? 'ccf-b' : 
                         paper.ccfLevel === 'C' ? 'ccf-c' : 'ccf-n';
        
        const authorsText = paper.authors.length > 0 ? paper.authors.join(', ') : '未知作者';
        const tagsHtml = paper.tags.map(tag => `<span class="tag">${tag}</span>`).join('');

        return `
            <div class="paper-card" data-id="${paper.id}">
                <div class="paper-header">
                    <div class="paper-titles">
                        <div class="paper-title-cn">${this.escapeHtml(paper.titleCn)}</div>
                        <div class="paper-title-en">${this.escapeHtml(paper.titleEn)}</div>
                    </div>
                    <div class="paper-meta">
                        <span class="meta-tag ${ccfClass}">CCF-${paper.ccfLevel}</span>
                        <span class="meta-tag year">${paper.year}</span>
                        <span class="meta-tag conference">${this.escapeHtml(paper.conference)}</span>
                    </div>
                </div>
                <div class="paper-body">
                    <div class="paper-authors">👥 ${this.escapeHtml(authorsText)}</div>
                    ${paper.abstract ? `<div class="paper-abstract">📝 ${this.escapeHtml(paper.abstract)}</div>` : ''}
                    ${tagsHtml ? `<div class="paper-tags">🏷️ ${tagsHtml}</div>` : ''}
                </div>
                <div class="paper-actions">
                    <button class="btn btn-secondary delete-paper" data-id="${paper.id}">删除</button>
                    ${paper.doi ? `<a href="${this.escapeHtml(paper.doi)}" target="_blank" class="btn btn-primary">查看原文</a>` : ''}
                </div>
            </div>
        `;
    }

    // HTML转义
    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // 绑定卡片事件
    bindCardEvents() {
        document.querySelectorAll('.delete-paper').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.target.dataset.id;
                this.deletePaper(id);
            });
        });
    }

    // 删除单篇文献
    deletePaper(id) {
        const index = this.papers.findIndex(p => p.id === id);
        if (index !== -1) {
            this.papers.splice(index, 1);
            this.savePapers();
            this.applyFilters();
            this.showNotification('文献已删除', 'success');
        }
    }

    // 应用筛选
    applyFilters() {
        const keyword = document.getElementById('filterKeyword').value.toLowerCase().trim();
        const ccfLevel = document.getElementById('filterCCF').value;
        const conference = document.getElementById('filterConference').value.toLowerCase().trim();
        const year = document.getElementById('filterYear').value;
        const freeText = document.getElementById('filterFreeText').value.toLowerCase().trim();

        let filtered = [...this.papers];

        if (keyword) {
            filtered = filtered.filter(p => 
                p.tags.some(tag => tag.toLowerCase().includes(keyword)) ||
                p.titleCn.toLowerCase().includes(keyword) ||
                p.titleEn.toLowerCase().includes(keyword)
            );
        }

        if (ccfLevel !== 'all') {
            filtered = filtered.filter(p => p.ccfLevel === ccfLevel);
        }

        if (conference) {
            filtered = filtered.filter(p => 
                p.conference.toLowerCase().includes(conference)
            );
        }

        if (year !== 'all') {
            if (year === '2020') {
                filtered = filtered.filter(p => p.year <= 2020);
            } else {
                filtered = filtered.filter(p => p.year === parseInt(year));
            }
        }

        if (freeText) {
            filtered = filtered.filter(p => 
                p.titleCn.toLowerCase().includes(freeText) ||
                p.titleEn.toLowerCase().includes(freeText) ||
                p.abstract.toLowerCase().includes(freeText) ||
                p.authors.some(author => author.toLowerCase().includes(freeText)) ||
                p.conference.toLowerCase().includes(freeText)
            );
        }

        this.renderPapers(filtered);
        
        if (filtered.length < this.papers.length) {
            this.showNotification(`筛选结果：${filtered.length} 篇文献`, 'success');
        }
    }

    // 清除筛选
    clearFilters() {
        document.getElementById('filterKeyword').value = '';
        document.getElementById('filterCCF').value = 'all';
        document.getElementById('filterConference').value = '';
        document.getElementById('filterYear').value = 'all';
        document.getElementById('filterFreeText').value = '';
        this.renderPapers();
        this.showNotification('筛选条件已清除', 'success');
    }

    // 导出文献
    exportPapers() {
        if (this.papers.length === 0) {
            this.showNotification('没有文献可导出', 'warning');
            return;
        }

        const exportData = {
            exportedAt: new Date().toISOString(),
            totalPapers: this.papers.length,
            papers: this.papers
        };

        const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `文献导出_${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        this.showNotification('文献导出成功', 'success');
    }

    // 清空所有文献
    clearAllPapers() {
        if (this.papers.length === 0) {
            this.showNotification('没有文献可清空', 'warning');
            return;
        }

        if (confirm(`确定要清空所有 ${this.papers.length} 篇文献吗？此操作不可恢复。`)) {
            this.papers = [];
            this.savePapers();
            this.renderPapers();
            this.showNotification('所有文献已清空', 'success');
        }
    }
}

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
    new PaperManager();
});
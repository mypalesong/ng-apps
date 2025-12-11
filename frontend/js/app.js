/**
 * Knowledge Graph Extractor - Frontend Application
 * 2D/3D Graph Visualization with D3.js and Three.js
 */

// ================================================
// Global State
// ================================================
const state = {
    graphData: null,
    currentView: '2d',
    graph2D: null,
    graph3D: null,
    simulation: null,
    zoom: null
};

// ================================================
// DOM Elements
// ================================================
const elements = {
    textInput: document.getElementById('textInput'),
    extractBtn: document.getElementById('extractBtn'),
    charCount: document.getElementById('charCount'),
    resultsSummary: document.getElementById('resultsSummary'),
    nodeCount: document.getElementById('nodeCount'),
    edgeCount: document.getElementById('edgeCount'),
    tripleCount: document.getElementById('tripleCount'),
    triplesContainer: document.getElementById('triplesContainer'),
    btn2D: document.getElementById('btn2D'),
    btn3D: document.getElementById('btn3D'),
    graph2D: document.getElementById('graph2D'),
    graph3D: document.getElementById('graph3D'),
    svg2D: document.getElementById('svg2D'),
    container3D: document.getElementById('container3D'),
    emptyState2D: document.getElementById('emptyState2D'),
    emptyState3D: document.getElementById('emptyState3D'),
    graphControls: document.getElementById('graphControls'),
    zoomIn: document.getElementById('zoomIn'),
    zoomOut: document.getElementById('zoomOut'),
    resetView: document.getElementById('resetView'),
    loadingOverlay: document.getElementById('loadingOverlay'),
    toastContainer: document.getElementById('toastContainer'),
    apiStatus: document.getElementById('apiStatus')
};

// ================================================
// Initialization
// ================================================
document.addEventListener('DOMContentLoaded', () => {
    lucide.createIcons();
    initEventListeners();
    checkApiHealth();
    initGraph2D();
});

function initEventListeners() {
    // Text input
    elements.textInput.addEventListener('input', updateCharCount);

    // Extract button
    elements.extractBtn.addEventListener('click', extractKnowledgeGraph);

    // View switching
    elements.btn2D.addEventListener('click', () => switchView('2d'));
    elements.btn3D.addEventListener('click', () => switchView('3d'));

    // Graph controls
    elements.zoomIn.addEventListener('click', () => zoomGraph(1.3));
    elements.zoomOut.addEventListener('click', () => zoomGraph(0.7));
    elements.resetView.addEventListener('click', resetGraphView);

    // Window resize
    window.addEventListener('resize', debounce(handleResize, 250));
}

// ================================================
// API Functions
// ================================================
async function checkApiHealth() {
    try {
        const response = await fetch('/api/health');
        const data = await response.json();

        if (data.status === 'healthy') {
            elements.apiStatus.classList.add('connected');
            elements.apiStatus.querySelector('.status-text').textContent = 'Connected';
        } else {
            throw new Error('API unhealthy');
        }
    } catch (error) {
        elements.apiStatus.classList.add('error');
        elements.apiStatus.querySelector('.status-text').textContent = 'Disconnected';
    }
}

async function extractKnowledgeGraph() {
    const text = elements.textInput.value.trim();

    if (!text) {
        showToast('Please enter some text to extract knowledge graph.', 'error');
        return;
    }

    showLoading(true);
    elements.extractBtn.disabled = true;

    try {
        const response = await fetch('/api/extract', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ text })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.detail || 'Failed to extract knowledge graph');
        }

        if (result.success && result.data) {
            state.graphData = result.data;
            updateResults(result.data);
            renderGraph2D(result.data);
            if (state.graph3D) {
                renderGraph3D(result.data);
            }
            showToast('Knowledge graph extracted successfully!', 'success');
        } else {
            throw new Error(result.error || 'Unknown error occurred');
        }
    } catch (error) {
        console.error('Extraction error:', error);
        showToast(error.message, 'error');
    } finally {
        showLoading(false);
        elements.extractBtn.disabled = false;
    }
}

// ================================================
// UI Update Functions
// ================================================
function updateCharCount() {
    const count = elements.textInput.value.length;
    elements.charCount.textContent = `${count.toLocaleString()} characters`;
}

function updateResults(data) {
    elements.resultsSummary.style.display = 'flex';
    elements.nodeCount.textContent = data.nodes.length;
    elements.edgeCount.textContent = data.edges.length;
    elements.tripleCount.textContent = data.triples.length;

    // Update triples list
    elements.triplesContainer.innerHTML = data.triples.map((triple, index) => `
        <div class="triple-item">
            <div class="triple-row">
                <span class="triple-label subject">S</span>
                <span class="triple-value">${escapeHtml(triple.subject)}</span>
            </div>
            <div class="triple-row">
                <span class="triple-label predicate">P</span>
                <span class="triple-value">${escapeHtml(triple.predicate)}</span>
            </div>
            <div class="triple-row">
                <span class="triple-label object">O</span>
                <span class="triple-value">${escapeHtml(triple.object)}</span>
            </div>
        </div>
    `).join('');

    // Show graph controls
    elements.graphControls.style.display = 'flex';

    // Hide empty states
    elements.emptyState2D.classList.add('hidden');
    elements.emptyState3D.classList.add('hidden');
}

function switchView(view) {
    state.currentView = view;

    // Update buttons
    elements.btn2D.classList.toggle('active', view === '2d');
    elements.btn3D.classList.toggle('active', view === '3d');

    // Update views
    elements.graph2D.classList.toggle('active', view === '2d');
    elements.graph3D.classList.toggle('active', view === '3d');

    // Initialize 3D graph if needed
    if (view === '3d' && !state.graph3D) {
        initGraph3D();
        if (state.graphData) {
            renderGraph3D(state.graphData);
        }
    }
}

// ================================================
// 2D Graph (D3.js)
// ================================================
function initGraph2D() {
    const svg = d3.select('#svg2D');
    const container = elements.graph2D;
    const width = container.clientWidth;
    const height = container.clientHeight;

    svg.attr('viewBox', [0, 0, width, height]);

    // Add arrow marker
    svg.append('defs').append('marker')
        .attr('id', 'arrowhead')
        .attr('viewBox', '-0 -5 10 10')
        .attr('refX', 25)
        .attr('refY', 0)
        .attr('orient', 'auto')
        .attr('markerWidth', 8)
        .attr('markerHeight', 8)
        .attr('xoverflow', 'visible')
        .append('svg:path')
        .attr('d', 'M 0,-5 L 10,0 L 0,5')
        .attr('class', 'link-marker');

    // Create main group for zoom
    const g = svg.append('g').attr('class', 'graph-group');

    // Setup zoom
    state.zoom = d3.zoom()
        .scaleExtent([0.1, 4])
        .on('zoom', (event) => {
            g.attr('transform', event.transform);
        });

    svg.call(state.zoom);

    // Create layers
    g.append('g').attr('class', 'links-layer');
    g.append('g').attr('class', 'link-labels-layer');
    g.append('g').attr('class', 'nodes-layer');
}

function renderGraph2D(data) {
    const svg = d3.select('#svg2D');
    const container = elements.graph2D;
    const width = container.clientWidth;
    const height = container.clientHeight;

    svg.attr('viewBox', [0, 0, width, height]);

    const g = svg.select('.graph-group');

    // Prepare data with positions
    const nodes = data.nodes.map(n => ({ ...n }));
    const links = data.edges.map(e => ({
        ...e,
        source: e.source,
        target: e.target
    }));

    // Stop previous simulation
    if (state.simulation) {
        state.simulation.stop();
    }

    // Create force simulation
    state.simulation = d3.forceSimulation(nodes)
        .force('link', d3.forceLink(links).id(d => d.id).distance(150))
        .force('charge', d3.forceManyBody().strength(-400))
        .force('center', d3.forceCenter(width / 2, height / 2))
        .force('collision', d3.forceCollide().radius(50));

    // Clear existing elements
    g.select('.links-layer').selectAll('*').remove();
    g.select('.link-labels-layer').selectAll('*').remove();
    g.select('.nodes-layer').selectAll('*').remove();

    // Draw links
    const link = g.select('.links-layer')
        .selectAll('line')
        .data(links)
        .join('line')
        .attr('class', 'link')
        .attr('marker-end', 'url(#arrowhead)');

    // Draw link labels
    const linkLabel = g.select('.link-labels-layer')
        .selectAll('text')
        .data(links)
        .join('text')
        .attr('class', 'link-label')
        .text(d => d.label);

    // Draw nodes
    const node = g.select('.nodes-layer')
        .selectAll('g')
        .data(nodes)
        .join('g')
        .attr('class', 'node')
        .call(drag(state.simulation));

    node.append('circle')
        .attr('r', 20)
        .on('mouseover', function(event, d) {
            d3.select(this).transition()
                .duration(200)
                .attr('r', 25);
        })
        .on('mouseout', function(event, d) {
            d3.select(this).transition()
                .duration(200)
                .attr('r', 20);
        });

    node.append('text')
        .attr('dy', 35)
        .text(d => truncateText(d.label, 20));

    // Add title for full text on hover
    node.append('title')
        .text(d => d.label);

    // Update positions on tick
    state.simulation.on('tick', () => {
        link
            .attr('x1', d => d.source.x)
            .attr('y1', d => d.source.y)
            .attr('x2', d => d.target.x)
            .attr('y2', d => d.target.y);

        linkLabel
            .attr('x', d => (d.source.x + d.target.x) / 2)
            .attr('y', d => (d.source.y + d.target.y) / 2);

        node.attr('transform', d => `translate(${d.x},${d.y})`);
    });

    // Center the view
    setTimeout(() => {
        resetGraphView();
    }, 500);
}

function drag(simulation) {
    function dragstarted(event) {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        event.subject.fx = event.subject.x;
        event.subject.fy = event.subject.y;
    }

    function dragged(event) {
        event.subject.fx = event.x;
        event.subject.fy = event.y;
    }

    function dragended(event) {
        if (!event.active) simulation.alphaTarget(0);
        event.subject.fx = null;
        event.subject.fy = null;
    }

    return d3.drag()
        .on('start', dragstarted)
        .on('drag', dragged)
        .on('end', dragended);
}

// ================================================
// 3D Graph (Three.js + 3d-force-graph)
// ================================================
function initGraph3D() {
    const container = elements.container3D;

    state.graph3D = ForceGraph3D()(container)
        .backgroundColor('#0a0a0f')
        .nodeColor(() => '#6366f1')
        .nodeOpacity(0.9)
        .nodeResolution(16)
        .linkColor(() => '#4b5563')
        .linkOpacity(0.6)
        .linkWidth(2)
        .linkDirectionalArrowLength(6)
        .linkDirectionalArrowColor(() => '#6366f1')
        .nodeLabel(node => node.label)
        .linkLabel(link => link.label)
        .onNodeHover(node => {
            container.style.cursor = node ? 'pointer' : 'default';
        })
        .nodeThreeObject(node => {
            const sprite = new SpriteText(truncateText(node.label, 15));
            sprite.color = '#f9fafb';
            sprite.textHeight = 6;
            sprite.position.y = 15;
            return sprite;
        })
        .nodeThreeObjectExtend(true);
}

function renderGraph3D(data) {
    if (!state.graph3D) {
        initGraph3D();
    }

    const graphData = {
        nodes: data.nodes.map(n => ({ ...n })),
        links: data.edges.map(e => ({
            source: e.source,
            target: e.target,
            label: e.label
        }))
    };

    state.graph3D.graphData(graphData);

    // Fit to view after rendering
    setTimeout(() => {
        state.graph3D.zoomToFit(400, 100);
    }, 500);
}

// ================================================
// Graph Controls
// ================================================
function zoomGraph(factor) {
    if (state.currentView === '2d') {
        const svg = d3.select('#svg2D');
        svg.transition()
            .duration(300)
            .call(state.zoom.scaleBy, factor);
    } else if (state.graph3D) {
        const camera = state.graph3D.camera();
        camera.position.z *= 1 / factor;
    }
}

function resetGraphView() {
    if (state.currentView === '2d') {
        const svg = d3.select('#svg2D');
        const container = elements.graph2D;
        const width = container.clientWidth;
        const height = container.clientHeight;

        svg.transition()
            .duration(500)
            .call(
                state.zoom.transform,
                d3.zoomIdentity.translate(0, 0).scale(1)
            );
    } else if (state.graph3D) {
        state.graph3D.zoomToFit(400, 100);
    }
}

function handleResize() {
    const container = elements.graph2D;
    const width = container.clientWidth;
    const height = container.clientHeight;

    d3.select('#svg2D').attr('viewBox', [0, 0, width, height]);

    if (state.simulation) {
        state.simulation.force('center', d3.forceCenter(width / 2, height / 2));
        state.simulation.alpha(0.3).restart();
    }

    if (state.graph3D) {
        state.graph3D.width(elements.container3D.clientWidth);
        state.graph3D.height(elements.container3D.clientHeight);
    }
}

// ================================================
// Utility Functions
// ================================================
function showLoading(show) {
    elements.loadingOverlay.classList.toggle('active', show);
}

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const iconName = {
        success: 'check-circle',
        error: 'alert-circle',
        info: 'info'
    }[type];

    toast.innerHTML = `
        <i data-lucide="${iconName}" class="toast-icon"></i>
        <span class="toast-message">${escapeHtml(message)}</span>
    `;

    elements.toastContainer.appendChild(toast);
    lucide.createIcons({ icons: { [iconName]: lucide.icons[iconName] }, attrs: { class: 'toast-icon' } });

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(20px)';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function truncateText(text, maxLength) {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + '...';
}

function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

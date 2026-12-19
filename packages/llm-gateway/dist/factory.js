"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_PROVIDER_ORDER = void 0;
exports.createProvider = createProvider;
exports.createProviders = createProviders;
const groq_1 = require("./providers/groq");
const openai_1 = require("./providers/openai");
const together_1 = require("./providers/together");
const providerConstructors = {
    groq: (opts) => new groq_1.GroqProvider(opts),
    openai: (opts) => new openai_1.OpenAIProvider(opts),
    together: (opts) => new together_1.TogetherProvider(opts),
};
function createProvider(name, opts) {
    const ctor = providerConstructors[name];
    if (!ctor) {
        throw new Error(`Unsupported provider: ${name}`);
    }
    return ctor(opts);
}
function createProviders(names, opts) {
    const map = new Map();
    for (const n of names) {
        const o = opts[n];
        if (!o) {
            throw new Error(`Missing options for provider: ${n}`);
        }
        map.set(n, createProvider(n, o));
    }
    return map;
}
exports.DEFAULT_PROVIDER_ORDER = ['groq', 'openai', 'together'];
//# sourceMappingURL=factory.js.map
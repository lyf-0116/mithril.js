"use strict"

var Vnode = require("../render/vnode")

module.exports = function(render, schedule, console) {
	var subscriptions = []
	var pending = false
	var scheduled = false
	var syncVersion = 0
	var offset = -1

	function sync() {
		pending = false
		syncVersion++
		for (offset = 0; offset < subscriptions.length; offset += 2) {
			try { render(subscriptions[offset], Vnode(subscriptions[offset + 1]), redraw) }
			catch (e) { console.error(e) }
		}
		offset = -1
	}

	function redraw() {
		pending = true
		if (!scheduled) {
			scheduled = true
			schedule(function() {
				scheduled = false
				if (pending) sync()
			})
		}
	}

	redraw.sync = sync
	redraw.flush = function() {
		if (pending) sync()
	}
	redraw._syncVersion = function() {return syncVersion}

	function mount(root, component) {
		if (component != null && component.view == null && typeof component !== "function") {
			throw new TypeError("m.mount expects a component, not a vnode.")
		}

		var index = subscriptions.indexOf(root)
		if (index >= 0) {
			subscriptions.splice(index, 2)
			if (index <= offset) offset -= 2
			render(root, [])
		}

		if (component != null) {
			subscriptions.push(root, component)
			render(root, Vnode(component), redraw)
		}
	}

	return {mount: mount, redraw: redraw}
}

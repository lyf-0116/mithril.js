"use strict"

var o = require("ospec")
var browserMock = require("../../test-utils/browserMock")
var throttleMocker = require("../../test-utils/throttleMock")
var coreRenderer = require("../../render/render")
var apiMountRedraw = require("../../api/mount-redraw")
var apiRouter = require("../../api/router")
var h = require("../../render/hyperscript")

o.spec("redraw transaction", function() {
	var $window, root, throttleMock, mountRedraw

	o.beforeEach(function() {
		$window = browserMock({})
		$window.setTimeout = setTimeout
		root = $window.document.createElement("div")
		$window.document.body.appendChild(root)
		throttleMock = throttleMocker()
		mountRedraw = apiMountRedraw(coreRenderer($window), throttleMock.schedule, console)
	})

	o.afterEach(function() {
		mountRedraw.mount(root, null)
		throttleMock.fire()
		o(throttleMock.queueLength()).equals(0)
	})

	o("a synchronous flush invalidates the queued async redraw", function() {
		var view = o.spy()

		mountRedraw.mount(root, {view: view})
		mountRedraw.redraw()
		mountRedraw.redraw.sync()
		o(view.callCount).equals(2)

		throttleMock.fire()
		o(view.callCount).equals(2)
	})

	o("multiple redraws reuse one queued task", function() {
		var view = o.spy()

		mountRedraw.mount(root, {view: view})
		for (var i = 0; i < 200; i++) mountRedraw.redraw()
		o(view.callCount).equals(1)

		throttleMock.fire()
		o(view.callCount).equals(2)
	})

	o("repeated redraws keep the node count stable", function() {
		var rows = []
		for (var i = 0; i < 100; i++) rows.push(i)

		mountRedraw.mount(root, {
			view: function() {
				return h("div", rows.map(function(row) {
					return h("div", {key: row}, h("span", String(row)))
				}))
			},
		})

		function count(node) {
			var total = 1
			for (var i = 0; i < node.childNodes.length; i++) total += count(node.childNodes[i])
			return total
		}

		var before = count(root)
		for (var j = 0; j < 200; j++) {
			mountRedraw.redraw()
			throttleMock.fire()
		}
		o(count(root)).equals(before)
	})

	o("preexisting state is flushed before an event handler runs", function() {
		var state = {value: "old"}
		var submitted = []
		var root = $window.document.createElement("div")
		var component = {
			view: function() {
				var value = state.value
				return h("form", {
					onsubmit: function(e) {
						e.preventDefault()
						submitted.push(value)
					},
				}, h("input", {
					value: state.value,
					oninput: function(e) {state.value = e.target.value},
				}))
			},
		}

		mountRedraw.mount(root, component)

		var input = root.firstChild.firstChild
		var inputEvent = $window.document.createEvent("KeyboardEvent")
		inputEvent.initEvent("input", true, true)
		input.value = "current"
		input.dispatchEvent(inputEvent)

		var submitEvent = $window.document.createEvent("MouseEvents")
		submitEvent.initEvent("submit", true, true)
		root.firstChild.dispatchEvent(submitEvent)

		o(submitted).deepEquals(["current"])
	})
})

o.spec("route component identity", function() {
	var $window, root, throttleMock, mountRedraw, route

	o.beforeEach(function() {
		$window = browserMock({})
		$window.setTimeout = setTimeout
		root = $window.document.createElement("div")
		$window.document.body.appendChild(root)
		throttleMock = throttleMocker()
		mountRedraw = apiMountRedraw(coreRenderer($window), throttleMock.schedule, console)
		route = apiRouter($window, mountRedraw)
		route.prefix = "#!"
	})

	o.afterEach(function() {
		throttleMock.fire()
		o(throttleMock.queueLength()).equals(0)
	})

	o("a parameterized route initializes again after switching back", function(done) {
		var oninit = o.spy()
		var Component = {
			oninit: oninit,
			view: function(vnode) {return h("div", vnode.attrs.id)},
		}

		$window.location.href = "#!/items/1"
		route(root, "/items/1", {"/items/:id": Component})

		o(oninit.callCount).equals(1)

		setTimeout(function() {
			route.set("/items/2")
			setTimeout(function() {
				throttleMock.fire()
				o(oninit.callCount).equals(2)

				route.set("/items/1")
				setTimeout(function() {
					throttleMock.fire()
					o(oninit.callCount).equals(3)
					done()
				}, 20)
			}, 20)
		}, 20)
	})
})

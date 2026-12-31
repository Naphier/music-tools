import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"
import styles from "./select.module.css"

export default class Select extends React.Component {
  static propTypes = {
    options: types.array.isRequired,
    name: types.string,
  }

  constructor(props) {
    super(props)
    this.state = {}
  }

  onChange(e) {
    let value = e.target.value
    if (this.props.onChange) {
      if (String(value) === String(this.props.value)) {
        return
      }

      this.props.onChange(value)
    } else {
      if (String(value) === String(this.state.value)) {
        return
      }

      this.setState({ value })
    }
  }

  render() {
    let current = this.currentOption()

    return <div className={classNames(styles.select_component, this.props.className)}>
      <select id={this.props.id} value={current.value} name={this.props.name} onChange={e => this.onChange(e)}>
        {this.props.options.map(option => <option key={option.value} value={option.value}>{option.name}</option>)}
      </select>
    </div>
  }

  findOption(optionValue) {
    for (let o of this.props.options) {
      if (String(o.value) === String(optionValue)) {
        return o
      }
    }
  }

  // name of what's currently selected
  currentOption() {
    let searchValue = this.props.value ?? this.state.value

    if (searchValue != undefined) {
      return this.findOption(searchValue)
    } else {
      return this.props.options[0]
    }
  }
}

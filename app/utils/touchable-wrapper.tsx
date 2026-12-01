import { Component } from 'react';
import {
  TouchableHighlight as RNTouchableHighlight,
  type TouchableHighlightProps,
} from 'react-native';

export class TouchableHighlight extends Component<TouchableHighlightProps> {
  render() {
    return <RNTouchableHighlight {...this.props} />;
  }
}
